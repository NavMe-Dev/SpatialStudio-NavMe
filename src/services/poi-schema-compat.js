import { NAVME_LANGUAGES } from '../config/languages.js';

const optionalFields = new Set([
  'poi_names', 'descriptions', 'translate_name',
  'expected_normal_x', 'expected_normal_y', 'expected_normal_z',
  ...NAVME_LANGUAGES.flatMap(({ code }) => [`poi_name_${code}`, `description_${code}`]),
]);

export async function mutatePoiWithSchemaFallback(mutate, method, path, body) {
  const payload = { ...body };
  for (;;) {
    try {
      return await mutate(method, path, payload);
    } catch (error) {
      const { code, message } = error.cause ?? {};
      const field = code === 'PGRST204' && typeof message === 'string'
        ? message.match(/^Could not find the '(\w+)' column of 'navme_pois' in the schema cache$/)?.[1]
        : undefined;
      if (!optionalFields.has(field) || !Object.hasOwn(payload, field)) throw error;
      // PostgREST rejects an unknown column before executing the write.
      delete payload[field];
      if (Object.keys(payload).length === 0) throw error;
    }
  }
}
