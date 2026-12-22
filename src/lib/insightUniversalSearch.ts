// Universal Real-Time Open-Knowledge Federation & Safe Math/Unit Solver
// Zero API keys, zero backend proxy routes (keeps Vercel api/*.ts strictly at 12 files),
// zero eval(), zero AI-generated images — all factual articles & thumbnails come directly
// from Wikipedia (Bahasa Indonesia & English) under CC BY-SA 4.0 with clickable citations.

import type { InsightSearchResult, InsightSource } from './insightKnowledgeBase';
import type { TrustedWebImage } from './insightVisuals';

export interface UniversalSearchOutcome {
  result: InsightSearchResult;
  image: TrustedWebImage | null;
}

const NON_DESIGN_OVERRIDES =
  /\b(lubang hitam|black hole|sel darah merah|laut merah|laut hitam|bumi|planet|tata surya|galaksi|fotosintesis|biologi|kimia|fisika|matematika|aljabar|geometri bola|sejarah indonesia|perang dunia|proklamasi|presiden|wakil presiden|menteri|ibukota|ibu kota|benua|samudra|gunung|sungai|gempa|tsunami|cuaca|iklim|ekonomi|inflasi|deflasi|resesi|pajak|saham|kripto|bitcoin|resep|masak|memasak|makanan|minuman|nasi goreng|rendang|soto|bakso|kopi luwak|penyakit|gejala|obat|vitamin|anatomi|jantung|otak|paru|hukum pidana|pasal kuhp|sepak bola|bulu tangkis|olimpiade|negara|provinsi|kota|bandara|hewan|tumbuhan|dinosaurs|dinosaurus|astronomi|agama|filsafat|sosiologi|psikologi klinis|jarak .+ ke .+|harga emas|emas murni)\b/i;

const EXPLICIT_DESIGN_PATTERN =
  /#[0-9a-f]{3,6}\b|rgb\s*\(|hsl\s*\(|hsv\s*\(|cmyk\s*\(|\b(desain|design|grafis|graphic|warna|color|colour|kode warna|hex|rgb|hsl|hsv|hsb|cmyk|palet|palette|swatch|pantone|wcag|kontras warna|makna warna|arti warna|fungsi warna|kegunaan warna|saran warna|shade|tint|tipografi|typography|font|typeface|helvetica|roboto|inter|serif|sans serif|kerning|leading|tracking|layout|tata letak|grid|wireframe|prototype|prototipe|mockup|figma|canva|affinity|photoshop|illustrator|indesign|coreldraw|inkscape|procreate|blender|logo|branding|brand|rebranding|identitas visual|kemasan|packaging|poster|brosur|flyer|katalog|kartu nama|banner|spanduk|feed instagram|carousel|story 9:16|thumbnail|bleed|crop mark|margin aman|dpi|ppi|resolusi cetak|vektor|vector|raster|svg|png|webp|avif|pdf\/x|ui\/ux|ui design|ux design|bauhaus|swiss style|art deco|art nouveau|memphis design|brutalism|minimalism|minimalis|skema warna|komplementer|analogus|triadik|bentuk geometris|shape|lingkaran|segitiga|persegi|heksagon|spiral|halftone|polkadot|beground|background desain|latar belakang desain|ilustrasi|motion graphics|wayfinding|infografis|sistem desain|design system|order desain|jasa desain|revisi desain|hak cipta desain)\b/i;

const PURE_SHORT_COLOR_PATTERN =
  /^(?:(?:kode|arti|makna|fungsi|kegunaan|saran|palet|kontras|kombinasi|paduan)\s+)?(?:warna\s+)?(?:merah|biru|hijau|kuning|oranye|jingga|ungu|cokelat|coklat|hitam|putih|abu|abu-abu|pink|toska|cyan|teal|navy|indigo|maroon|marun|crimson|coral|koral|terakota|emerald|zamrud|sage|zaitun|olive|mint|lime|amber|emas|gold|mustard|lavender|lilac|violet|beige|krem|cream|peach|persik|magenta|fuchsia|perak|silver|slate|charcoal|red|blue|green|yellow|orange|purple|brown|black|white|gray|grey)(?:\s+(?:muda|tua|gelap|terang|pekat|pastel|neon|soft|lembut|cerah|navy|sage|marun|maroon|langit|royal|kobalt|mint|zaitun|zamrud|limau|emas|mustard|lemon|bata|delima|koral|toska|dongker|midnight|denim|botol|hutan|army|lumut)){0,2}$/i;

/**
 * Returns true if the user's query genuinely belongs to the local graphic-design / color / shape engine.
 * General-knowledge, science, history, geography, food, health, math, and everyday queries return false
 * so they route to the safe math solver or live open-knowledge encyclopedia instead of being forced into a design topic.
 */
export function isExplicitDesignOrColorQuery(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return false;
  if (PURE_SHORT_COLOR_PATTERN.test(trimmed)) return true;
  if (NON_DESIGN_OVERRIDES.test(trimmed)) {
    // Allow if the user explicitly mentions design/logo/color-code words alongside it
    return /\b(desain|design|grafis|logo|poster|kemasan|packaging|layout|kode warna|hex|rgb|cmyk|affinity|canva|figma|illustrator|photoshop)\b/i.test(
      trimmed
    );
  }
  return EXPLICIT_DESIGN_PATTERN.test(trimmed);
}

// ---------- Safe Math & Unit Conversion Evaluator (Zero eval / Function) ----------

function tokenizeMath(expr: string): string[] | null {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.,]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.,]/.test(expr[i])) {
        num += expr[i++];
      }
      // Normalize Indonesian comma decimal if single comma and no dot
      const normalized = num.includes('.') && num.includes(',')
        ? num.replace(/\./g, '').replace(',', '.')
        : num.replace(',', '.');
      if (isNaN(Number(normalized))) return null;
      tokens.push(normalized);
      continue;
    }
    if ('+-*/^()%'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (expr.slice(i, i + 4).toLowerCase() === 'sqrt') {
      tokens.push('sqrt');
      i += 4;
      continue;
    }
    return null;
  }
  return tokens.length > 0 ? tokens : null;
}

function evalSafeTokens(tokens: string[]): number | null {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePower();
      if (op === '/' && right === 0) throw new Error('div0');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === 'sqrt') {
      consume();
      const val = parseUnary();
      if (val < 0) throw new Error('negSqrt');
      return Math.sqrt(val);
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (tok === '(') {
      consume();
      const val = parseExpression();
      if (consume() !== ')') throw new Error('paren');
      return val;
    }
    if (tok !== undefined && !isNaN(Number(tok))) {
      consume();
      let val = Number(tok);
      if (peek() === '%') {
        consume();
        val = val / 100;
      }
      return val;
    }
    throw new Error('syntax');
  }

  try {
    const result = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

function formatNumber(n: number): string {
  if (Number.isInteger(n) && Math.abs(n) < 1e15) {
    return n.toLocaleString('id-ID');
  }
  return Number(n.toPrecision(10)).toLocaleString('id-ID', { maximumFractionDigits: 8 });
}

const LENGTH_TO_M: Record<string, { factor: number; label: string }> = {
  mm: { factor: 0.001, label: 'milimeter (mm)' },
  milimeter: { factor: 0.001, label: 'milimeter (mm)' },
  cm: { factor: 0.01, label: 'sentimeter (cm)' },
  sentimeter: { factor: 0.01, label: 'sentimeter (cm)' },
  m: { factor: 1, label: 'meter (m)' },
  meter: { factor: 1, label: 'meter (m)' },
  km: { factor: 1000, label: 'kilometer (km)' },
  kilometer: { factor: 1000, label: 'kilometer (km)' },
  in: { factor: 0.0254, label: 'inci (in)' },
  inci: { factor: 0.0254, label: 'inci (in)' },
  inch: { factor: 0.0254, label: 'inci (in)' },
  ft: { factor: 0.3048, label: 'kaki (ft)' },
  kaki: { factor: 0.3048, label: 'kaki (ft)' },
  px: { factor: 0.0254 / 96, label: 'piksel (px @96 DPI)' },
};

const WEIGHT_TO_G: Record<string, { factor: number; label: string }> = {
  mg: { factor: 0.001, label: 'miligram (mg)' },
  g: { factor: 1, label: 'gram (g)' },
  gram: { factor: 1, label: 'gram (g)' },
  kg: { factor: 1000, label: 'kilogram (kg)' },
  kilogram: { factor: 1000, label: 'kilogram (kg)' },
  ton: { factor: 1_000_000, label: 'ton' },
  lb: { factor: 453.59237, label: 'pon (lb)' },
  oz: { factor: 28.349523, label: 'ons internasional (oz)' },
};

const DATA_TO_BYTES: Record<string, { factor: number; label: string }> = {
  b: { factor: 1, label: 'byte (B)' },
  byte: { factor: 1, label: 'byte (B)' },
  kb: { factor: 1024, label: 'kilobyte (KB)' },
  mb: { factor: 1024 ** 2, label: 'megabyte (MB)' },
  gb: { factor: 1024 ** 3, label: 'gigabyte (GB)' },
  tb: { factor: 1024 ** 4, label: 'terabyte (TB)' },
};

const TIME_TO_S: Record<string, { factor: number; label: string }> = {
  detik: { factor: 1, label: 'detik' },
  s: { factor: 1, label: 'detik' },
  menit: { factor: 60, label: 'menit' },
  jam: { factor: 3600, label: 'jam' },
  hari: { factor: 86400, label: 'hari' },
};

export function trySolveMathOrUnit(rawQuery: string): UniversalSearchOutcome | null {
  const q = rawQuery.trim();
  if (!q) return null;

  // 1. Percentage of number: "15% dari 250000" / "15% of 250000"
  const pctMatch = q.match(/^(?:berapa\s+)?([0-9]+(?:[.,][0-9]+)?)\s*%\s*(?:dari|of)\s*([0-9]+(?:[.,][0-9]+)?)\s*\??$/i);
  if (pctMatch) {
    const pct = Number(pctMatch[1].replace(',', '.'));
    const base = Number(pctMatch[2].replace(',', '.'));
    if (!isNaN(pct) && !isNaN(base)) {
      const value = (pct / 100) * base;
      return {
        image: null,
        result: {
          id: `math_pct_${pct}_${base}`,
          question: `${pct}% dari ${formatNumber(base)}`,
          canonicalQuestion: `${pct}% dari ${formatNumber(base)}`,
          answer: `Hasil: ${formatNumber(value)}\n\nPerhitungan: (${formatNumber(pct)} ÷ 100) × ${formatNumber(base)} = ${formatNumber(value)}.`,
          sources: [
            {
              id: 'si_math',
              title: 'Perhitungan Aritmetika Deterministik',
              publisher: 'Kalkulator Bawaan Sistem',
              credibility: 'verified',
              trustScore: 100,
            },
          ],
          category: 'Matematika & Konversi',
          isAdminItem: false,
          score: 1000,
        },
      };
    }
  }

  // 2. Unit conversion: "10 km ke m", "1920 px to cm", "25 c ke f"
  const convMatch = q.match(/^(?:konversi\s+|ubah\s+|berapa\s+)?(-?[0-9]+(?:[.,][0-9]+)?)\s*([a-z°]+)\s*(?:ke|to|dalam|jadi|=)\s*([a-z°]+)\s*\??$/i);
  if (convMatch) {
    const val = Number(convMatch[1].replace(',', '.'));
    const from = convMatch[2].toLowerCase().replace(/°/g, '');
    const to = convMatch[3].toLowerCase().replace(/°/g, '');
    if (!isNaN(val)) {
      const unitTables = [LENGTH_TO_M, WEIGHT_TO_G, DATA_TO_BYTES, TIME_TO_S];
      for (const table of unitTables) {
        if (table[from] && table[to]) {
          const out = (val * table[from].factor) / table[to].factor;
          const note =
            from === 'px' || to === 'px'
              ? '\n\nCatatan: konversi piksel menggunakan standar CSS layar 96 DPI (1 inci = 96 px). Untuk cetak 300 DPI, bagi/kalikan rasio dengan 3,125.'
              : '';
          return {
            image: null,
            result: {
              id: `unit_${val}_${from}_${to}`,
              question: `Konversi ${formatNumber(val)} ${from} ke ${to}`,
              canonicalQuestion: `Konversi ${val} ${from} ke ${to}`,
              answer: `${formatNumber(val)} ${table[from].label} = ${formatNumber(out)} ${table[to].label}.${note}`,
              sources: [
                {
                  id: 'si_unit',
                  title: 'International System of Units (SI) & CSS Reference Pixel',
                  publisher: 'BIPM / W3C',
                  url: 'https://www.bipm.org/en/measurement-units',
                  credibility: 'verified',
                  trustScore: 100,
                },
              ],
              category: 'Matematika & Konversi',
              isAdminItem: false,
              score: 1000,
            },
          };
        }
      }

      // Temperature
      const normTemp = (u: string) =>
        u === 'c' || u === 'celsius' || u === 'celcius' ? 'c' : u === 'f' || u === 'fahrenheit' ? 'f' : u === 'k' || u === 'kelvin' ? 'k' : null;
      const tf = normTemp(from);
      const tt = normTemp(to);
      if (tf && tt) {
        const celsius = tf === 'c' ? val : tf === 'f' ? ((val - 32) * 5) / 9 : val - 273.15;
        const out = tt === 'c' ? celsius : tt === 'f' ? (celsius * 9) / 5 + 32 : celsius + 273.15;
        const label = { c: '°C (Celsius)', f: '°F (Fahrenheit)', k: 'K (Kelvin)' };
        return {
          image: null,
          result: {
            id: `temp_${val}_${tf}_${tt}`,
            question: `Konversi ${formatNumber(val)}${label[tf]} ke ${label[tt]}`,
            canonicalQuestion: `Konversi suhu ${val} ${tf} ke ${tt}`,
            answer: `${formatNumber(val)} ${label[tf]} = ${formatNumber(out)} ${label[tt]}.`,
            sources: [
              {
                id: 'bipm_temp',
                title: 'SI Base Unit: Kelvin & Celsius Scale',
                publisher: 'BIPM',
                url: 'https://www.bipm.org/en/measurement-units',
                credibility: 'verified',
                trustScore: 100,
              },
            ],
            category: 'Matematika & Konversi',
            isAdminItem: false,
            score: 1000,
          },
        };
      }
    }
  }

  // 3. Direct arithmetic expression: "25 * 48", "berapa 1200 / 8?", "akar 144"
  let expr = q
    .replace(/^(?:berapa(?:\s+hasil)?|hitunglah|hitung)\s+/i, '')
    .replace(/[=?]+$/g, '')
    .replace(/\b(?:akar(?:\s+kuadrat)?(?:\s+dari)?)\s+/gi, 'sqrt ')
    .replace(/\s*[×xX]\s*/g, ' * ')
    .replace(/\s*[÷:]\s*/g, ' / ')
    .replace(/\s+(?:ditambah|plus)\s+/gi, ' + ')
    .replace(/\s+(?:dikurangi|minus)\s+/gi, ' - ')
    .replace(/\s+(?:dikali)\s+/gi, ' * ')
    .replace(/\s+(?:dibagi)\s+/gi, ' / ')
    .trim();

  // Only treat as arithmetic if it contains at least one operator or sqrt
  if (/[+\-*/^%]|sqrt/i.test(expr) && /^[0-9.,+\-*/^()%\ssqrt]+$/i.test(expr)) {
    const tokens = tokenizeMath(expr);
    if (tokens) {
      const value = evalSafeTokens(tokens);
      if (value !== null) {
        return {
          image: null,
          result: {
            id: `math_${expr.replace(/\s+/g, '')}`,
            question: `Hasil dari ${q.replace(/\?+$/, '')}`,
            canonicalQuestion: expr,
            answer: `Hasil: ${formatNumber(value)}\n\nEkspresi dievaluasi: ${expr} = ${formatNumber(value)}.`,
            sources: [
              {
                id: 'math_eval',
                title: 'Evaluasi Ekspresi Matematika Deterministik',
                publisher: 'Kalkulator Bawaan Sistem',
                credibility: 'verified',
                trustScore: 100,
              },
            ],
            category: 'Matematika & Konversi',
            isAdminItem: false,
            score: 1000,
          },
        };
      }
    }
  }

  return null;
}

// ---------- Open-Knowledge Federation (Wikipedia ID -> EN fallback, CORS origin=*) ----------

const wikiCache = new Map<string, UniversalSearchOutcome | null>();

export function extractEncyclopediaQuery(rawQuery: string): string {
  return rawQuery
    .trim()
    .replace(/[?!.]+$/g, '')
    .replace(
      /^(?:tolong\s+)?(?:jelaskan|ceritakan|sebutkan|tampilkan|cari|berikan|bagaimana\s+cara|bagaimana\s+proses|bagaimana|apa\s+itu|apa\s+yang\s+dimaksud\s+dengan|apa\s+arti\s+dari|apa\s+arti|apakah|siapa\s+itu|siapakah|siapa|kapan|dimana|di\s+mana|mengapa|kenapa|berapa|pengertian\s+dari|pengertian|definisi\s+dari|definisi|arti\s+kata|arti|what\s+is\s+(?:a|an|the)?|who\s+is|who\s+was|how\s+does|how\s+to|when\s+was|where\s+is|why\s+is|define)\s+/i,
      ''
    )
    .trim();
}

async function queryWikipediaLang(
  lang: 'id' | 'en',
  searchTerm: string,
  originalQuestion: string,
  signal?: AbortSignal
): Promise<UniversalSearchOutcome | null> {
  const host = `https://${lang}.wikipedia.org`;
  const searchUrl =
    `${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchTerm)}` +
    `&srlimit=3&utf8=1&format=json&origin=*`;

  const searchRes = await fetch(searchUrl, { signal });
  if (!searchRes.ok) return null;
  const searchJson = await searchRes.json();
  const hits: Array<{ title: string; pageid: number; snippet?: string }> = searchJson?.query?.search || [];
  if (hits.length === 0) return null;

  const topHit = hits[0];
  const detailUrl =
    `${host}/w/api.php?action=query&prop=extracts|pageimages|info` +
    `&exintro=1&explaintext=1&exsentences=6&inprop=url&pithumbsize=900` +
    `&pageids=${topHit.pageid}&format=json&origin=*`;

  const detailRes = await fetch(detailUrl, { signal });
  if (!detailRes.ok) return null;
  const detailJson = await detailRes.json();
  const page = detailJson?.query?.pages?.[String(topHit.pageid)];
  if (!page) return null;

  const extract: string = (page.extract || '').trim();
  if (extract.length < 40) return null;

  const fullUrl: string = page.fullurl || `${host}/wiki/${encodeURIComponent(topHit.title.replace(/ /g, '_'))}`;
  const providerLabel = lang === 'id' ? 'Wikipedia Bahasa Indonesia' : 'Wikipedia (English)';

  const source: InsightSource = {
    id: `wiki_${lang}_${topHit.pageid}`,
    title: page.title || topHit.title,
    publisher: `${providerLabel} (CC BY-SA 4.0)`,
    url: fullUrl,
    credibility: 'verified',
    trustScore: 88,
  };

  const thumbUrl: string | undefined = page.thumbnail?.source;
  const image: TrustedWebImage | null = thumbUrl
    ? {
        url: thumbUrl,
        title: page.title || topHit.title,
        license: 'CC BY-SA 4.0 / Wikimedia',
        sourcePage: fullUrl,
        provider: providerLabel,
      }
    : null;

  const displayTitle =
    originalQuestion.trim().split(/\s+/).length >= 3 || originalQuestion.trim().endsWith('?')
      ? originalQuestion.trim().charAt(0).toUpperCase() + originalQuestion.trim().slice(1)
      : page.title || topHit.title;

  const paragraphs = extract
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const formattedAnswer =
    paragraphs.length > 0
      ? `${paragraphs.join('\n\n')}\n\n(Ringkasan ensiklopedia terbuka dari ${providerLabel} untuk topik "${page.title || topHit.title}". [1])`
      : extract;

  return {
    image,
    result: {
      id: `wiki_${lang}_${topHit.pageid}`,
      question: displayTitle,
      canonicalQuestion: page.title || topHit.title,
      answer: formattedAnswer,
      sources: [source],
      category: lang === 'id' ? 'Ensiklopedia Umum' : 'Ensiklopedia Global',
      isAdminItem: false,
      score: 900,
      wikimediaQuery: null,
    },
  };
}

async function queryPubMed(
  searchTerm: string,
  originalQuestion: string,
  signal?: AbortSignal
): Promise<UniversalSearchOutcome | null> {
  const esearchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(searchTerm)}` +
    `&retmax=3&sort=relevance&retmode=json`;
  const searchRes = await fetch(esearchUrl, { signal });
  if (!searchRes.ok) return null;
  const searchJson = await searchRes.json();
  const ids: string[] = searchJson?.esearchresult?.idlist || [];
  if (ids.length === 0) return null;

  const esumUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
  const sumRes = await fetch(esumUrl, { signal });
  if (!sumRes.ok) return null;
  const sumJson = await sumRes.json();
  const resultMap = sumJson?.result || {};

  const studies: Array<{ pmid: string; title: string; journal: string; pubdate: string; url: string }> = [];
  for (const id of ids) {
    const item = resultMap[id];
    if (item?.title) {
      studies.push({
        pmid: id,
        title: String(item.title).replace(/\.$/, ''),
        journal: String(item.fulljournalname || item.source || 'PubMed'),
        pubdate: String(item.pubdate || ''),
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      });
    }
  }
  if (studies.length === 0) return null;

  const answerLines = studies.map(
    (st, idx) => `${idx + 1}. "${st.title}" — ${st.journal}${st.pubdate ? ` (${st.pubdate})` : ''}. [${idx + 1}]`
  );

  return {
    image: null,
    result: {
      id: `pubmed_${ids[0]}`,
      question: originalQuestion.trim().charAt(0).toUpperCase() + originalQuestion.trim().slice(1),
      canonicalQuestion: searchTerm,
      answer: [
        `Ditemukan ${studies.length} literatur ilmiah medis terbaru di PubMed (National Library of Medicine / NIH) terkait "${searchTerm}":`,
        answerLines.join('\n'),
        'Catatan: Gunakan tautan sumber di bawah untuk membaca abstrak lengkapnya. Informasi riset ini bukan pengganti diagnosis dokter.',
      ].join('\n\n'),
      sources: studies.map((st) => ({
        id: `pmid_${st.pmid}`,
        title: st.title,
        publisher: `${st.journal} — PubMed / NIH`,
        url: st.url,
        credibility: 'verified' as const,
        trustScore: 95,
      })),
      category: 'Riset Medis (PubMed)',
      isAdminItem: false,
      score: 880,
      wikimediaQuery: null,
    },
  };
}

async function queryWikidata(
  searchTerm: string,
  originalQuestion: string,
  signal?: AbortSignal
): Promise<UniversalSearchOutcome | null> {
  const url =
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(searchTerm)}` +
    `&language=id&uselang=id&limit=3&format=json&origin=*`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const json = await res.json();
  const list: Array<{ id: string; label?: string; description?: string; concepturi?: string }> = json?.search || [];
  const best = list.find((e) => e.description && e.description.length > 8);
  if (!best) return null;
  const entityUrl = best.concepturi || `https://www.wikidata.org/wiki/${best.id}`;
  return {
    image: null,
    result: {
      id: `wikidata_${best.id}`,
      question: originalQuestion.trim().charAt(0).toUpperCase() + originalQuestion.trim().slice(1),
      canonicalQuestion: best.label || searchTerm,
      answer: `${best.label || searchTerm}: ${best.description}. [1]`,
      sources: [
        {
          id: `wd_${best.id}`,
          title: best.label || best.id,
          publisher: 'Wikidata (CC0)',
          url: entityUrl,
          credibility: 'verified',
          trustScore: 84,
        },
      ],
      category: 'Ensiklopedia Umum',
      isAdminItem: false,
      score: 820,
      wikimediaQuery: null,
    },
  };
}

async function queryWiktionary(
  searchTerm: string,
  originalQuestion: string,
  signal?: AbortSignal
): Promise<UniversalSearchOutcome | null> {
  if (searchTerm.split(/\s+/).length > 2) return null;
  const url =
    `https://id.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(searchTerm.toLowerCase())}` +
    `&prop=extracts|info&explaintext=1&inprop=url&format=json&origin=*`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const json = await res.json();
  const pages = json?.query?.pages || {};
  const page = Object.values(pages)[0] as any;
  if (!page || page.missing !== undefined) return null;
  const extract = String(page.extract || '').trim().slice(0, 700);
  if (extract.length < 25) return null;
  const fullUrl = page.fullurl || `https://id.wiktionary.org/wiki/${encodeURIComponent(searchTerm)}`;
  return {
    image: null,
    result: {
      id: `wikt_${page.pageid}`,
      question: originalQuestion.trim().charAt(0).toUpperCase() + originalQuestion.trim().slice(1),
      canonicalQuestion: page.title || searchTerm,
      answer: `${extract} [1]`,
      sources: [
        {
          id: `wikt_src_${page.pageid}`,
          title: `Definisi "${page.title || searchTerm}"`,
          publisher: 'Wiktionary Bahasa Indonesia (CC BY-SA 4.0)',
          url: fullUrl,
          credibility: 'verified',
          trustScore: 82,
        },
      ],
      category: 'Kamus & Definisi',
      isAdminItem: false,
      score: 810,
      wikimediaQuery: null,
    },
  };
}

export async function fetchUniversalKnowledgeResult(
  rawQuery: string,
  signal?: AbortSignal,
  options?: { preferHealthPubMed?: boolean }
): Promise<UniversalSearchOutcome | null> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  const cacheKey = `${options?.preferHealthPubMed ? 'h:' : ''}${trimmed.toLowerCase()}`;
  if (wikiCache.has(cacheKey)) {
    return wikiCache.get(cacheKey) || null;
  }

  const cleaned = extractEncyclopediaQuery(trimmed);
  const candidates = cleaned && cleaned.length >= 2 && cleaned.toLowerCase() !== trimmed.toLowerCase()
    ? [cleaned, trimmed]
    : [trimmed];

  try {
    // 1. Wikipedia Bahasa Indonesia
    for (const term of candidates) {
      const idOutcome = await queryWikipediaLang('id', term, trimmed, signal);
      if (idOutcome) {
        wikiCache.set(cacheKey, idOutcome);
        return idOutcome;
      }
    }

    // 2. If health/medical query & not in Wikipedia ID, check PubMed/NIH peer-reviewed literature
    if (options?.preferHealthPubMed) {
      const pmOutcome = await queryPubMed(cleaned || trimmed, trimmed, signal);
      if (pmOutcome) {
        wikiCache.set(cacheKey, pmOutcome);
        return pmOutcome;
      }
    }

    // 3. Wikipedia Bahasa Inggris (nearly 7M global articles)
    for (const term of candidates) {
      const enOutcome = await queryWikipediaLang('en', term, trimmed, signal);
      if (enOutcome) {
        wikiCache.set(cacheKey, enOutcome);
        return enOutcome;
      }
    }

    // 4. Wikidata structured entity fallback
    const wdOutcome = await queryWikidata(cleaned || trimmed, trimmed, signal);
    if (wdOutcome) {
      wikiCache.set(cacheKey, wdOutcome);
      return wdOutcome;
    }

    // 5. Wiktionary ID dictionary fallback for short terms
    const wiktOutcome = await queryWiktionary(cleaned || trimmed, trimmed, signal);
    if (wiktOutcome) {
      wikiCache.set(cacheKey, wiktOutcome);
      return wiktOutcome;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return null;
  }

  wikiCache.set(cacheKey, null);
  return null;
}

export async function fetchUniversalSuggestions(
  rawQuery: string,
  limit = 4,
  signal?: AbortSignal
): Promise<string[]> {
  const cleaned = extractEncyclopediaQuery(rawQuery);
  if (cleaned.length < 3) return [];
  try {
    const url =
      `https://id.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleaned)}` +
      `&limit=${limit}&namespace=0&format=json&origin=*`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[1])) {
      return (data[1] as string[]).filter((s) => typeof s === 'string' && s.trim().length > 0);
    }
  } catch {
    return [];
  }
  return [];
}
