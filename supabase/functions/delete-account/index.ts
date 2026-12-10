import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(
  body: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

async function deleteStoragePrefix(
  serviceAdmin: ReturnType<typeof createClient>,
  bucket: string,
  prefix: string
): Promise<void> {
  try {
    const { data: items } = await serviceAdmin.storage
      .from(bucket)
      .list(prefix, { limit: 1000 });

    if (!Array.isArray(items) || items.length === 0) return;

    const filesToDelete: string[] = [];
    for (const item of items) {
      if (!item.name) continue;
      const fullPath = `${prefix}/${item.name}`;
      if (item.id === null) {
        // Subfolder (e.g. {userId}/{familyMemberId})
        await deleteStoragePrefix(serviceAdmin, bucket, fullPath);
      } else {
        filesToDelete.push(fullPath);
      }
    }

    if (filesToDelete.length > 0) {
      await serviceAdmin.storage.from(bucket).remove(filesToDelete);
    }
  } catch {
    // Ignore missing buckets or already-empty folders
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { error: 'Account deletion service is not configured on the server.' },
      500
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ error: 'Missing Authorization token' }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return jsonResponse(
      { error: 'Unauthorized: invalid or expired session' },
      401
    );
  }

  const serviceAdmin = createClient(supabaseUrl, serviceRoleKey);
  const uid = user.id;

  try {
    // 1. Delete all private storage files owned by this user
    await Promise.all([
      deleteStoragePrefix(serviceAdmin, 'medical-records', uid),
      deleteStoragePrefix(serviceAdmin, 'health-records', uid),
      deleteStoragePrefix(serviceAdmin, 'prescription-files', uid),
      deleteStoragePrefix(serviceAdmin, 'doctor-credentials', uid),
    ]);

    // 2. Delete database records belonging to the user
    await serviceAdmin
      .from('doctor_pin_sessions')
      .delete()
      .or(`patient_id.eq.${uid},doctor_user_id.eq.${uid}`);

    await serviceAdmin
      .from('consent_permissions')
      .delete()
      .or(`patient_id.eq.${uid},doctor_id.eq.${uid}`);

    await serviceAdmin
      .from('appointments')
      .delete()
      .or(`patient_id.eq.${uid},patient_user_id.eq.${uid},doctor_id.eq.${uid}`);

    await serviceAdmin
      .from('prescriptions')
      .delete()
      .or(`patient_id.eq.${uid},patient_user_id.eq.${uid},doctor_id.eq.${uid}`);

    await serviceAdmin
      .from('health_documents')
      .delete()
      .eq('patient_id', uid);

    await serviceAdmin
      .from('medical_history')
      .delete()
      .eq('patient_id', uid);

    await serviceAdmin
      .from('patient_vitals')
      .delete()
      .eq('patient_id', uid);

    await serviceAdmin
      .from('family_members')
      .delete()
      .eq('user_id', uid);

    await serviceAdmin
      .from('doctor_applications')
      .delete()
      .eq('user_id', uid);

    await serviceAdmin
      .from('profiles')
      .delete()
      .eq('id', uid);

    // 3. Delete Supabase Auth identity permanently
    const { error: deleteUserErr } = await serviceAdmin.auth.admin.deleteUser(
      uid
    );
    if (deleteUserErr) {
      return jsonResponse(
        { error: deleteUserErr.message || 'Could not remove Auth user.' },
        500
      );
    }

    return jsonResponse({ deleted: true, userId: uid }, 200);
  } catch (err) {
    return jsonResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Unexpected error while deleting account.',
      },
      500
    );
  }
});
