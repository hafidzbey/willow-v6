/**
 * The smallest request body a schema accepts, read from the published contract.
 *
 * Both e2e sweeps need this for the same reason: a refusal has to come from a decision about the
 * resource, not from the shape of the request. A route that answers 400 because the sweep omitted a
 * required field proves nothing about who may call it, and a placeholder that is not the format the
 * schema declares (`uuid`, `date-time`) is rejected by the same pipe a real caller goes through.
 *
 * Kept here rather than in each harness so the two cannot drift: `route-authz.e2e.mjs` calls every
 * operation anonymously and as a stranger, and `route-roles.e2e.mjs` calls every declaring
 * operation as each role of a tenant.
 */

/** A schema reference is a pointer into `components.schemas`. */
export function deref(document, schema) {
  if (!schema || typeof schema !== 'object') return schema
  if (!schema.$ref) return schema
  const path = schema.$ref.replace(/^#\//, '').split('/')
  return path.reduce((node, key) => node?.[key], document)
}

export function placeholder(document, schema, uuid) {
  const resolved = deref(document, schema)
  if (!resolved) return undefined
  if (resolved.enum) return resolved.enum[0]
  if (resolved.anyOf) return placeholder(document, resolved.anyOf[0], uuid)
  if (resolved.oneOf) return placeholder(document, resolved.oneOf[0], uuid)
  switch (resolved.type) {
    case 'string':
      if (resolved.format === 'uuid') return uuid()
      if (resolved.format === 'date-time') return new Date().toISOString()
      {
        // A value that is the same between runs stops being a probe: a unique column answers 409,
        // a lookup answers 200 about a row an earlier run created, and the refusal under test is
        // never reached. Stay inside the declared length and satisfy the lowercase/digit/hyphen
        // shape the API's own patterns use.
        const min = Math.max(1, resolved.minLength ?? 1)
        const max = resolved.maxLength ?? 64
        const unique = `p${uuid().replace(/-/g, '').slice(0, 8)}`
        return unique.length < min ? unique.padEnd(min, 'x') : unique.slice(0, Math.max(min, max))
      }
    case 'integer':
    case 'number':
      return resolved.exclusiveMinimum ? (resolved.minimum ?? 0) + 1 : resolved.minimum ?? 1
    case 'boolean':
      return false
    case 'array': {
      const items = Array.isArray(resolved.items) ? resolved.items[0] : resolved.items
      const minimum = resolved.minItems ?? 0
      return minimum > 0 ? Array.from({ length: minimum }, () => placeholder(document, items, uuid)) : []
    }
    case 'object': {
      const keys = resolved.required ?? []
      // An all-optional body still has to change something: an empty object is a 400 by design
      // (`Tidak ada yang diubah`), which would look like a decision about the resource.
      if (keys.length === 0 && resolved.properties) {
        const first = Object.keys(resolved.properties)[0]
        if (first) keys.push(first)
      }
      const body = {}
      for (const key of keys) body[key] = placeholder(document, resolved.properties?.[key], uuid)
      return body
    }
    default:
      return undefined
  }
}
