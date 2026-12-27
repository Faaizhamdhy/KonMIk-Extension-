// ID: ext_mgkomik
// NAME: MgKomik
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #1E88E5
// ICON: https://one.mgkomik.to/favicon.ico
// REFERER: https://one.mgkomik.to/

/**
 * Ekstensi KonMik untuk MgKomik (https://one.mgkomik.to/)
 * List via API /api/browse (JSON + HTML fragment), detail & chapter via HTML.
 */

const BASE = 'https://one.mgkomik.to';

const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': `${BASE}/`,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

const xhrHeaders = Object.assign({}, headers, {
    'X-Requested-With': 'XMLHttpRequest',
    'Accept': 'application/json, text/plain, */*',
});

async function fetchHtml(url) {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
}

async function fetchJson(url) {
    const res = await fetch(url, { headers: xhrHeaders });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
}

function cleanText(str) {
    if (!str) return '';
    return String(str)
        .replace(/<[^>]+>/g, ' ')
        .replace(/&quot;/g, '"')
        .replace(/&#8211;/g, '–')
        .replace(/&#8217;/g, "'")
        .replace(/&#038;/g, '&')
        .replace(/&amp;/g, '&')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractMatch(regex, str, defaultVal = '') {
    const m = str.match(regex);
    return m ? (m[1] || '').trim() : defaultVal;
}

function extractAll(regex, str) {
    const matches = [];
    let m;
    while ((m = regex.exec(str)) !== null) {
        matches.push(m);
    }
    return matches;
}

function fullUrl(path) {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    if (path.startsWith('//')) return 'https:' + path;
    return `${BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function extractSlug(urlOrSlug) {
    if (!urlOrSlug) return '';
    const s = String(urlOrSlug);
    const m = s.match(/\/komik\/([^\/\?#]+)/i);
    if (m) return m[1];
    if (!s.includes('/')) return s;
    const parts = s.replace(/\/+$/, '').split('/');
    return parts[parts.length - 1] || s;
}

function mapSort(sort) {
    const s = (sort || 'latest').toLowerCase();
    if (s === 'popular' || s === 'trending' || s === 'popularity') return 'trending';
    if (s === 'rating') return 'rating';
    if (s === 'newest' || s === 'new') return 'new';
    if (s === 'title' || s === 'alphabetical' || s === 'alphabet') return 'alphabet';
    if (s === 'titlereverse' || s === 'za' || s === 'alphabetical_desc') return 'za';
    // default / update / latest
    return 'latest';
}

function parseCard(block) {
    const href = extractMatch(/class=['"]card-cover['"][^>]+href=['"]([^'"]+)['"]/i, block) ||
                 extractMatch(/href=['"](\/komik\/[^'"]+)['"]/i, block);
    if (!href) return null;

    const slug = extractSlug(href);
    if (!slug) return null;

    const title = cleanText(
        extractMatch(/class=['"]card-title['"][^>]*(?:title=['"]([^'"]+)['"])?/i, block) ||
        extractMatch(/class=['"]card-title['"][\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i, block) ||
        extractMatch(/title=['"]([^'"]+)['"]/i, block)
    );

    let cover = extractMatch(/class=['"]card-cover['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"]/i, block);
    if (!cover) {
        cover = extractMatch(/<img[^>]+src=['"]([^'"]+)['"]/i, block);
    }

    const rating = cleanText(
        extractMatch(/class=['"]card-rating['"][^>]*>([\s\S]*?)<\/span>/i, block)
    ).replace(/[^\d.]/g, '') || '0';

    // latest chapter dari card-chapters (baris pertama)
    const latest = cleanText(
        extractMatch(/class=['"]ch-pill['"]>([\s\S]*?)<\/span>/i, block) ||
        extractMatch(/class=['"]card-chapters['"][\s\S]*?Chapter\s*([0-9.]+)/i, block)
    );

    const views = cleanText(
        extractMatch(/i-eye[\s\S]*?<\/svg>\s*([^<]+)/i, block)
    ) || '-';

    return {
        id: slug,
        title: title || 'Untitled',
        cover_url: fullUrl(cover),
        latest_chapter: latest || '',
        rating: rating || '0',
        views: views
    };
}

var KonmikExtension = {
    /**
     * Katalog / pencarian.
     * filters.sort: latest | popular | rating | newest | title
     */
    async getList(page = 1, query = '', filters = {}) {
        const params = [];
        params.push(`page=${page || 1}`);

        if (query && String(query).trim()) {
            params.push(`q=${encodeURIComponent(String(query).trim())}`);
        }

        const order = mapSort(filters && filters.sort);
        if (order) {
            params.push(`order=${order}`);
        }

        // filter opsional (jika app mengirim)
        if (filters && filters.status) {
            const st = String(filters.status).toLowerCase();
            if (st === 'ongoing') params.push('status=ongoing');
            else if (st === 'completed' || st === 'finished') params.push('status=completed');
            else if (st === 'hiatus' || st === 'paused') params.push('status=hiatus');
        }

        if (filters && filters.type) {
            const t = String(filters.type).toLowerCase();
            if (t === 'manga' || t === 'manhwa' || t === 'manhua') {
                params.push(`types[]=${t}`);
            }
        }

        if (filters && filters.year) {
            params.push(`year=${encodeURIComponent(String(filters.year))}`);
        }

        const url = `${BASE}/api/browse?${params.join('&')}`;
        const json = await fetchJson(url);
        const html = (json && json.html) ? String(json.html) : '';
        if (!html) return { manga_list: [] };

        // potong per article.card
        const cardRegex = /<article class=['"]card['"][\s\S]*?<\/article>/gi;
        const cards = html.match(cardRegex) || [];
        const mangaList = [];
        const seen = new Set();

        for (const block of cards) {
            const item = parseCard(block);
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            mangaList.push(item);
        }

        return { manga_list: mangaList };
    },

    /**
     * Detail + daftar chapter.
     */
    async getDetail(slug) {
        const clean = extractSlug(slug);
        const url = clean.startsWith('http') ? clean : `${BASE}/komik/${clean}/`;
        const html = await fetchHtml(url);

        const title = cleanText(
            extractMatch(/<h1[^>]*class=['"][^'"]*d-title[^'"]*['"][^>]*>([\s\S]*?)<\/h1>/i, html) ||
            extractMatch(/<h1[^>]*>([\s\S]*?)<\/h1>/i, html, 'Untitled')
        );

        let cover = extractMatch(
            /id=['"]dCover['"][^>]*src=['"]([^'"]+)['"]/i,
            html
        ) || extractMatch(
            /<img[^>]+id=['"]dCover['"][^>]*src=['"]([^'"]+)['"]/i,
            html
        ) || extractMatch(
            /property=['"]og:image['"][^>]+content=['"]([^'"]+)['"]/i,
            html
        ) || extractMatch(
            /content=['"]([^'"]+)['"][^>]+property=['"]og:image['"]/i,
            html
        );

        const description = cleanText(
            extractMatch(/class=['"][^'"]*syn-body[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i, html) ||
            extractMatch(/class=['"][^'"]*syn-body[^'"]*['"][^>]*><p>([\s\S]*?)<\/p>/i, html) ||
            'Tidak ada deskripsi.'
        );

        // info-table: Author, Artist, dll
        const author = cleanText(
            extractMatch(/Author<\/dt>\s*<dd>([\s\S]*?)<\/dd>/i, html) ||
            extractMatch(/Author[\s\S]*?<dd>([\s\S]*?)<\/dd>/i, html) ||
            'Unknown'
        );
        const artist = cleanText(
            extractMatch(/Artist<\/dt>\s*<dd>([\s\S]*?)<\/dd>/i, html) ||
            extractMatch(/Artist[\s\S]*?<dd>([\s\S]*?)<\/dd>/i, html) ||
            author
        );

        const rating = cleanText(
            extractMatch(/id=['"]rateAvg['"][^>]*>([\s\S]*?)<\/[^>]+>/i, html)
        ).replace(/[^\d.]/g, '') || '0';

        // genres: a.chip href=/genre/...
        const genreMatches = extractAll(
            /href=['"][^'"]*\/genre\/[^'"]+['"][^>]*>([^<]+)<\/a>/gi,
            html
        );
        const genres = [...new Set(genreMatches.map(g => cleanText(g[1])).filter(Boolean))];

        // chapters: #chList > li
        const chBlock = extractMatch(
            /id=['"]chList['"][^>]*>([\s\S]*?)(?:<\/ul>|<\/ol>|<div class=['"][^'"]*load)/i,
            html
        ) || extractMatch(
            /id=['"]chList['"][^>]*>([\s\S]{0,200000})/i,
            html
        ) || '';

        const chapterRegex = /<li[^>]*data-n=['"]([^'"]*)['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]*>[\s\S]*?<span class=['"]ch-name['"]>([\s\S]*?)<\/span>[\s\S]*?(?:<time[^>]*datetime=['"]([^'"]*)['"][^>]*>([\s\S]*?)<\/time>)?/gi;
        let chapterMatches = extractAll(chapterRegex, chBlock);

        // fallback tanpa data-n
        if (chapterMatches.length === 0) {
            const simple = /<li[^>]*>[\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]*>[\s\S]*?<span class=['"]ch-name['"]>([\s\S]*?)<\/span>[\s\S]*?(?:<time[^>]*>([\s\S]*?)<\/time>)?/gi;
            chapterMatches = extractAll(simple, chBlock).map(m => ['', m[1], m[2], '', m[3] || '']);
        }

        const chapters = chapterMatches.map(m => {
            // regex utama: m[1]=data-n, m[2]=href, m[3]=title, m[4]=datetime, m[5]=time text
            // fallback: m[1]=href, m[2]=title, m[3]=time text (sudah di-map di atas dengan data-n='')
            let chUrl, chTitle, chDate;
            if (m[2] && String(m[2]).includes('/')) {
                chUrl = fullUrl(m[2]);
                chTitle = cleanText(m[3] || '');
                chDate = cleanText(m[5] || m[4] || '-');
            } else {
                chUrl = fullUrl(m[1]);
                chTitle = cleanText(m[2] || '');
                chDate = cleanText(m[3] || '-');
            }

            if (!chTitle) {
                const num = extractMatch(/chapter[-\/]?([0-9]+(?:\.[0-9]+)?)/i, chUrl);
                chTitle = num ? `Chapter ${num}` : 'Chapter';
            }

            return {
                id: chUrl,
                title: chTitle,
                endpoint: chUrl,
                date: chDate || '-'
            };
        });

        return {
            title: title || 'Untitled',
            cover_url: fullUrl(cover),
            description: description,
            author: author,
            artist: artist,
            rating: rating,
            views: '-',
            genres: genres,
            chapters: chapters
        };
    },

    /**
     * URL gambar halaman chapter.
     */
    async getChapterImages(endpoint) {
        if (!endpoint) return [];

        let url = endpoint;
        if (!url.startsWith('http')) {
            url = url.startsWith('/') ? `${BASE}${url}` : `${BASE}/${url}`;
        }

        const html = await fetchHtml(url);

        // figure.rd-page img
        const figureRegex = /<figure[^>]*class=['"][^'"]*rd-page[^'"]*['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"]/gi;
        let matches = extractAll(figureRegex, html);

        // fallback: img di dalam area reader
        if (matches.length === 0) {
            const alt = /<img[^>]+(?:data-src|src)=['"]([^'"]+)['"]/gi;
            matches = extractAll(alt, html)
                .filter(m => {
                    const u = m[1] || '';
                    return u.includes('/manga/') || u.includes('downloader-app') ||
                           /\.(webp|jpg|jpeg|png)(\?|$)/i.test(u);
                });
        }

        const images = [];
        const seen = new Set();

        for (const m of matches) {
            let src = m[1];
            if (!src || src.startsWith('data:') || src.includes('banner') || src.includes('flagcdn')) continue;
            src = fullUrl(src);
            if (seen.has(src)) continue;
            seen.add(src);
            images.push(src);
        }

        return images;
    }
};
