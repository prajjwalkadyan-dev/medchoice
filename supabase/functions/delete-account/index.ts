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
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const { data: items, error: listErr } = await serviceAdmin.storage
      .from(bucket)
      .list(prefix, { limit: pageSize, offset });

    if (listErr) {
      // Bucket may not exist in older projects; ignore only missing bucket errors
      if (/not found/i.test(listErr.message)) return;
      throw new Error(`Storage list failed (${bucket}/${prefix}): ${listErr.message}`);
    }

    if (!Array.isArray(items) || items.length === 0) break;

    const filesToDelete: string[] = [];
    for (const item of items) {
      if (!item.name) continue;
      const fullPath = `${prefix}/${item.name}`;
      if (item.id === null) {
        await deleteStoragePrefix(serviceAdmin, bucket, fullPath);
      } else {
        filesToDelete.push(fullPath);
      }
    }

    if (filesToDelete.length > 0) {
      const { error: removeErr } = await serviceAdmin.storage
        .from(bucket)
        .remove(filesToDelete);
      if (removeErr) {
        throw new Error(
          `Storage remove failed (${bucket}/${prefix}): ${removeErr.message}`
        );
      }
    }

    if (items.length < pageSize) break;
    offset += pageSize;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let body: { confirm?: unknown } = {};
  try {
    body = (await req.json()) as { confirm?: unknown };
  } catch {
    return jsonResponse({ error: 'Confirmation body { confirm: true } is required.' }, 400);
  }
  if (body?.confirm !== true) {
    return jsonResponse(
      { error: 'Explicit confirmation { confirm: true } is required to delete your account.' },
      400
    );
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

  const assertNoDbError = (step: string, err: { message: string } | null) => {
    if (err) throw new Error(`${step}: ${err.message}`);
  };

  try {
    // 0. Lookup user's doctor_applications id if they registered as a partner
    const { data: docApps, error: docLookupErr } = await serviceAdmin
      .from('doctor_applications')
      .select('id')
      .eq('user_id', uid);
    assertNoDbError('doctor_applications lookup', docLookupErr);
    const doctorAppIds = (docApps ?? []).map((d) => String(d.id));

    // 1. Delete all private storage files belonging directly to this user
    await Promise.all([
      deleteStoragePrefix(serviceAdmin, 'medical-records', uid),
      deleteStoragePrefix(serviceAdmin, 'health-records', uid),
      deleteStoragePrefix(serviceAdmin, 'prescription-files', uid),
      deleteStoragePrefix(serviceAdmin, 'doctor-credentials', uid),
    ]);

    // 2. Delete user-owned session & personal clinical records
    const { error: pinErr } = await serviceAdmin
      .from('doctor_pin_sessions')
      .delete()
      .or(`patient_id.eq.${uid},doctor_user_id.eq.${uid},scoped_doctor_id.eq.${uid}`);
    assertNoDbError('doctor_pin_sessions delete', pinErr);

    const { error: attemptErr } = await serviceAdmin
      .from('pin_redemption_attempts')
      .delete()
      .eq('doctor_user_id', uid);
    assertNoDbError('pin_redemption_attempts delete', attemptErr);

    const { error: consentErr } = await serviceAdmin
      .from('consent_permissions')
      .delete()
      .or(`patient_id.eq.${uid},doctor_id.eq.${uid}`);
    assertNoDbError('consent_permissions delete', consentErr);

    const { error: aiLimitErr } = await serviceAdmin
      .from('ai_rate_limits')
      .delete()
      .eq('user_id', uid);
    assertNoDbError('ai_rate_limits delete', aiLimitErr);

    const aptFilter = [
      `patient_id.eq.${uid}`,
      `patient_user_id.eq.${uid}`,
      `doctor_id.eq.${uid}`,
      ...doctorAppIds.map((id) => `doctor_application_id.eq.${id}`),
    ].join(',');
    const { error: aptErr } = await serviceAdmin
      .from('appointments')
      .delete()
      .or(aptFilter);
    assertNoDbError('appointments delete', aptErr);

    // 3. Delete prescriptions owned by this patient ONLY; anonymize doctor FK when a doctor leaves
    //    so other patients' historical prescriptions are never destroyed.
    const { error: rxPatientDelErr } = await serviceAdmin
      .from('prescriptions')
      .delete()
      .or(`patient_id.eq.${uid},patient_user_id.eq.${uid}`);
    assertNoDbError('patient prescriptions delete', rxPatientDelErr);

    const { error: rxDocDetachErr } = await serviceAdmin
      .from('prescriptions')
      .update({
        doctor_id: null,
        doctor_user_id: null,
        doctor_application_id: null,
        doctor_name: 'Deleted Doctor Account',
      })
      .or(`doctor_id.eq.${uid},doctor_user_id.eq.${uid}`);
    assertNoDbError('doctor prescriptions anonymize', rxDocDetachErr);

    const { error: docsErr } = await serviceAdmin
      .from('health_documents')
      .delete()
      .eq('patient_id', uid);
    assertNoDbError('health_documents delete', docsErr);

    const { error: histErr } = await serviceAdmin
      .from('medical_history')
      .delete()
      .eq('patient_id', uid);
    assertNoDbError('medical_history delete', histErr);

    const { error: vitalsErr } = await serviceAdmin
      .from('patient_vitals')
      .delete()
      .eq('patient_id', uid);
    assertNoDbError('patient_vitals delete', vitalsErr);

    const { error: famErr } = await serviceAdmin
      .from('family_members')
      .delete()
      .eq('user_id', uid);
    assertNoDbError('family_members delete', famErr);

    const { error: docAppErr } = await serviceAdmin
      .from('doctor_applications')
      .delete()
      .eq('user_id', uid);
    assertNoDbError('doctor_applications delete', docAppErr);

    const { error: profErr } = await serviceAdmin
      .from('profiles')
      .delete()
      .eq('id', uid);
    assertNoDbError('profiles delete', profErr);

    // 4. Delete Supabase Auth identity permanently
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
