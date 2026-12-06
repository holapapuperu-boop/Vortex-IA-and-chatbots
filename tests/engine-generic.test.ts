import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { TEMPLATES } from '../scripts/templates'
import { buildSystemPrompt } from '../src/lib/ai/prompt'
import {
  DEFAULT_QUICK_REPLIES,
  DEFAULT_WELCOME,
  MAX_QUICK_REPLIES,
  MAX_QUICK_REPLY_CHARS,
  MAX_WELCOME_CHARS,
  resolveQuickReplies,
  resolveWelcome,
} from '../src/lib/chat/config'
import { SlugSchema } from '../src/lib/chat/schema'

const ROOT = join(__dirname, '..')

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? listFiles(full) : [full]
  })
}

describe('el núcleo del motor no depende de ningún rubro', () => {
  // Todo lo que sea específico de un tipo de negocio vive en las plantillas (datos), nunca aquí.
  const ENGINE_FILES = [
    join(ROOT, 'src/lib/ai/prompt.ts'),
    join(ROOT, 'src/lib/ai/engine.ts'),
    ...listFiles(join(ROOT, 'src/lib/chat')),
    ...listFiles(join(ROOT, 'src/components/chat')),
    ...listFiles(join(ROOT, 'src/app/chat')),
    ...listFiles(join(ROOT, 'src/app/api/chat')),
  ]
  const VERTICAL_WORDS = /(óptic|optic|lente|armaz[oó]n|\bmicas?\b|veterinar|mascota|perro|gato|restaurante|salón|peluquer|barber|cl[ií]nica|dental)/i

  it('revisa los archivos esperados', () => {
    assert.ok(ENGINE_FILES.length >= 10, `solo se encontraron ${ENGINE_FILES.length} archivos`)
  })

  for (const file of ENGINE_FILES) {
    it(`sin vocabulario de un rubro: ${file.replace(ROOT + '/', '')}`, () => {
      const hit = readFileSync(file, 'utf8').match(VERTICAL_WORDS)
      assert.equal(hit, null, `aparece "${hit?.[0]}": muévelo a la plantilla/instrucciones del negocio`)
    })
  }

  it('el prompt base de un negocio sin datos tampoco menciona ningún rubro', () => {
    const p = buildSystemPrompt(
      { name: 'Negocio X', description: null, business_type: null, phone: null, address: null },
      { name: 'Asistente', provider: 'gemini', model: 'm', system_instructions: null, temperature: 0.4 },
      []
    )
    assert.equal(p.match(VERTICAL_WORDS), null)
  })
})

describe('plantillas de negocio (solo datos)', () => {
  const entries = Object.entries(TEMPLATES)

  it('hay más de un rubro registrado: el motor ya sirve a negocios distintos', () => {
    assert.ok(entries.length >= 2)
  })

  it('cada slug es válido para la URL y único', () => {
    const slugs = entries.map(([, t]) => t.org.slug)
    for (const s of slugs) assert.ok(SlugSchema.safeParse(s).success, s)
    assert.equal(new Set(slugs).size, slugs.length)
  })

  for (const [key, t] of entries) {
    describe(`plantilla "${key}"`, () => {
      it('tiene negocio, asistente y conocimiento completos', () => {
        assert.ok(t.org.name && t.org.phone && t.org.address && t.org.business_type)
        assert.ok(t.assistant.name && t.assistant.instructions.trim().length > 20)
        assert.ok(t.knowledge.length >= 5)
        for (const k of t.knowledge) assert.ok(k.title && k.category && k.content.trim().length > 10, k.title)
      })

      it('no repite títulos de conocimiento (el seed identifica cada entrada por su título)', () => {
        const titles = t.knowledge.map((k) => k.title)
        assert.equal(new Set(titles).size, titles.length)
      })

      it('incluye horarios y contacto, que el chat necesita para cualquier rubro', () => {
        const cats = t.knowledge.map((k) => `${k.title} ${k.category}`.toLowerCase()).join(' ')
        assert.match(cats, /horario/)
        assert.match(cats, /contacto|ubicaci/)
      })

      it('sus atajos y saludo respetan los topes', () => {
        const q = t.assistant.quick_replies ?? []
        assert.ok(q.length <= MAX_QUICK_REPLIES)
        for (const r of q) assert.ok(r.length > 0 && r.length <= MAX_QUICK_REPLY_CHARS, r)
        assert.ok((t.assistant.welcome_message ?? '').length <= MAX_WELCOME_CHARS)
      })

      it('el mismo motor arma su prompt con SUS datos y ninguno de los otros negocios', () => {
        const prompt = buildSystemPrompt(
          { ...t.org, description: t.org.description },
          { name: t.assistant.name, provider: 'gemini', model: 'm', system_instructions: t.assistant.instructions, temperature: 0.4 },
          t.knowledge
        )
        assert.ok(prompt.includes(t.org.name))
        assert.ok(prompt.includes(t.knowledge[0].content))
        for (const [otherKey, other] of entries) {
          if (otherKey === key) continue
          assert.ok(!prompt.includes(other.org.name), `${other.org.name} aparece en el prompt de ${t.org.name}`)
          assert.ok(!prompt.includes(other.knowledge[0].content))
        }
      })
    })
  }
})

describe('configuración de presentación del chat', () => {
  it('saludo: usa el del negocio sustituyendo {asistente} y {negocio}', () => {
    assert.equal(
      resolveWelcome('Hola, soy {asistente} de {negocio}. ¡{negocio}!', { assistantName: 'Luna', businessName: 'Patitas' }),
      'Hola, soy Luna de Patitas. ¡Patitas!'
    )
  })

  it('saludo: sin configurar usa el genérico, también con texto vacío', () => {
    const expected = DEFAULT_WELCOME.replace('{asistente}', 'Vera').replace('{negocio}', 'Mi Negocio')
    for (const v of [null, undefined, '', '   ']) {
      assert.equal(resolveWelcome(v, { assistantName: 'Vera', businessName: 'Mi Negocio' }), expected)
    }
  })

  it('saludo: se recorta al tope', () => {
    const out = resolveWelcome('x'.repeat(MAX_WELCOME_CHARS + 100), { assistantName: 'a', businessName: 'b' })
    assert.equal(out.length, MAX_WELCOME_CHARS)
  })

  it('atajos: sin configurar usan los genéricos', () => {
    for (const v of [null, undefined, [], ['', '   ']]) assert.deepEqual(resolveQuickReplies(v), DEFAULT_QUICK_REPLIES)
  })

  it('atajos: limpia, quita repetidos, recorta y aplica el máximo', () => {
    const out = resolveQuickReplies(['  A  ', 'A', '', 'B', 'x'.repeat(200), 'C', 'D', 'E'])
    assert.deepEqual(out.slice(0, 2), ['A', 'B'])
    assert.equal(out.length, MAX_QUICK_REPLIES)
    assert.equal(out[2].length, MAX_QUICK_REPLY_CHARS)
  })

  it('los atajos genéricos no son de ningún rubro', () => {
    assert.equal(DEFAULT_QUICK_REPLIES.join(' ').match(/(óptic|lente|veterinar|mascota)/i), null)
  })
})
