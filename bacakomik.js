// ID: ext_bacakomik
// NAME: BacaKomik
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #D13030
// ICON: https://bacakomik.cx/wp-content/uploads/2023/11/Ikon-HD-Bacakomik-e1700846109308.png
// REFERER: https://bacakomik.cx/

/**
 * Ekstensi KonMik untuk BacaKomik (https://bacakomik.cx/)
 * Mendukung katalog, pencarian, detail, daftar chapter, dan gambar reader.
 */

const BASE = 'https://bacakomik.cx';

const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Referer': `${BASE}/`,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

async function fetchHtml(url) {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
}

function cleanText(str) {
    if (!str) return '';
    return str
        .replace(/<[^>]+>/g, ' ')
        .replace(/&#8211;/g, '–')
        .replace(/&#8217;/g, "'")
        .replace(/&#8220;/g, '"')
        .replace(/&#8221;/g, '"')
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
    if (!s.includes('/')) return s;
    const m = s.match(/\/komik\/([^\/\?#]+)/i);
    if (m) return m[1];
    // fallback: last path segment
    const parts = s.replace(/\/+$/, '').split('/');
    return parts[parts.length - 1] || s;
}

var KonmikExtension = {
    /**
     * Katalog / pencarian komik.
     * filters.sort: 'latest' | 'popular' | 'update' | 'title' | dll
     */
    async getList(page = 1, query = '', filters = {}) {
        let url = `${BASE}/daftar-komik/`;
        if (page > 1) {
            url += `page/${page}/`;
        }

        const params = [];
        const sort = (filters && filters.sort) ? String(filters.sort).toLowerCase() : 'update';

        let order = 'update';
        if (sort === 'popular' || sort === 'popularity') order = 'popular';
        else if (sort === 'latest' || sort === 'newest') order = 'latest';
        else if (sort === 'title' || sort === 'alphabetical') order = 'title';
        else if (sort === 'titlereverse' || sort === 'alphabetical_desc') order = 'titlereverse';
        else order = 'update';

        params.push(`order=${order}`);

        if (query && String(query).trim()) {
            params.push(`title=${encodeURIComponent(String(query).trim())}`);
        }

        url += '?' + params.join('&');
        const html = await fetchHtml(url);

        // Setiap kartu: <div class="animepost"> ... </div>
        const cardRegex = /<div class=['"]animepost['"]>[\s\S]*?(?=<div class=['"]animepost['"]>|$)/gi;
        const cards = html.match(cardRegex) || [];
        const mangaList = [];
        const seen = new Set();

        for (const block of cards) {
            const href = extractMatch(/href=['"](https?:\/\/[^'"]*\/komik\/[^'"]+)['"]/i, block) ||
                         extractMatch(/href=['"](\/komik\/[^'"]+)['"]/i, block);
            if (!href) continue;

            const slug = extractSlug(href);
            if (!slug || seen.has(slug)) continue;
            seen.add(slug);

            let cover = extractMatch(/<img[^>]+(?:data-lazy-src|data-src|src)=['"]([^'"]+)['"]/i, block);
            if (cover && cover.startsWith('data:')) {
                // coba ambil data-lazy-src dulu
                cover = extractMatch(/data-lazy-src=['"]([^'"]+)['"]/i, block) ||
                        extractMatch(/data-src=['"]([^'"]+)['"]/i, block) || cover;
            }
            if (cover && cover.startsWith('data:')) cover = '';

            const title = cleanText(
                extractMatch(/<div class=['"]tt['"]>\s*<h4>([\s\S]*?)<\/h4>/i, block) ||
                extractMatch(/title=['"](?:Komik\s+)?([^'"]+)['"]/i, block)
            );

            // latest chapter (opsional, sering tidak ada di list)
            const latest = cleanText(
                extractMatch(/<div class=['"]epxs['"]>([\s\S]*?)<\/div>/i, block) ||
                extractMatch(/Chapter\s*([0-9.]+)/i, block) || ''
            );

            const rating = cleanText(
                extractMatch(/width:\s*([0-9]+)%/i, block)
            );
            // width 71% ≈ rating ~7.1 (skala 10)
            let ratingStr = '0';
            if (rating) {
                const pct = parseInt(rating, 10);
                if (!isNaN(pct)) ratingStr = (pct / 10).toFixed(1);
            }

            mangaList.push({
                id: slug,
                title: title || 'Untitled',
                cover_url: fullUrl(cover),
                latest_chapter: latest ? (latest.startsWith('Chapter') ? latest : `Ch. ${latest}`) : '',
                rating: ratingStr,
                views: '-'
            });
        }

        return { manga_list: mangaList };
    },

    /**
     * Detail komik + daftar chapter.
     * slug = id dari getList (slug komik)
     */
    async getDetail(slug) {
        const clean = extractSlug(slug);
        const url = clean.startsWith('http') ? clean : `${BASE}/komik/${clean}/`;
        const html = await fetchHtml(url);

        let title = cleanText(
            extractMatch(/<h1[^>]*class=['"][^'"]*entry-title[^'"]*['"][^>]*>([\s\S]*?)<\/h1>/i, html) ||
            extractMatch(/<h1[^>]*>([\s\S]*?)<\/h1>/i, html, 'Untitled')
        );
        // hilangkan prefix "Komik "
        title = title.replace(/^Komik\s+/i, '').trim();

        let cover = extractMatch(
            /class=['"]thumb['"][\s\S]*?(?:data-lazy-src|data-src|src)=['"]([^'"]+)['"]/i,
            html
        );
        if (!cover || cover.startsWith('data:')) {
            cover = extractMatch(/property=['"]og:image['"][^>]+content=['"]([^'"]+)['"]/i, html) ||
                    extractMatch(/content=['"]([^'"]+)['"][^>]+property=['"]og:image['"]/i, html) || '';
        }
        if (cover && cover.startsWith('data:')) cover = '';

        // deskripsi
        let rawDesc = extractMatch(
            /class=['"]entry-content entry-content-single['"][^>]*>([\s\S]*?)<\/div>/i,
            html
        );
        let description = cleanText(rawDesc || '');
        // potong "bercerita tentang" seperti di parser Kotlin
        const aboutIdx = description.toLowerCase().indexOf('bercerita tentang');
        if (aboutIdx !== -1) {
            description = description.substring(aboutIdx + 'bercerita tentang'.length).trim();
        }
        if (!description) description = 'Tidak ada deskripsi.';

        // author / artist
        const author = cleanText(
            extractMatch(/Author:?<\/b>\s*(?:<a[^>]*>)?([^<]+)/i, html) ||
            extractMatch(/Author:?\s*([^<\n]+)/i, html) || 'Unknown'
        );
        const artist = cleanText(
            extractMatch(/Artis(?:t)?:?<\/b>\s*(?:<a[^>]*>)?([^<]+)/i, html) ||
            extractMatch(/Artis(?:t)?:?\s*([^<\n]+)/i, html) || author
        );

        // genres
        const genreMatches = extractAll(
            /href=['"][^'"]*\/genres\/[^'"]+['"][^>]*>([^<]+)<\/a>/gi,
            html
        );
        const genres = [...new Set(genreMatches.map(g => cleanText(g[1])).filter(Boolean))];

        // status (opsional, tidak wajib di return KonMik)
        // const statusText = cleanText(extractMatch(/Status:?<\/b>\s*([^<]+)/i, html));

        // chapters: #chapter_list li
        const chapterBlock = extractMatch(
            /id=['"]chapter_list['"][^>]*>([\s\S]*?)<\/ul>/i,
            html
        ) || html;

        const chapterRegex = /<li[^>]*>[\s\S]*?<span class=['"]lchx['"]>\s*<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>[\s\S]*?<span class=['"]dt['"][^>]*>[\s\S]*?(?:<a[^>]*>)?([^<]*)/gi;
        let chapterMatches = extractAll(chapterRegex, chapterBlock);

        // fallback lebih longgar
        if (chapterMatches.length === 0) {
            const simple = /<span class=['"]lchx['"]>\s*<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
            chapterMatches = extractAll(simple, chapterBlock).map(m => [m[0], m[1], m[2], '']);
        }

        const chapters = chapterMatches.map(m => {
            let chUrl = fullUrl(m[1]);
            let chTitle = cleanText(m[2] || '');
            // bersihkan tag <chapter> di dalam teks
            chTitle = chTitle.replace(/<\/?chapter>/gi, '').replace(/\s+/g, ' ').trim();
            if (!chTitle) {
                const num = extractMatch(/chapter[-\s]+([0-9]+(?:\.[0-9]+)?)/i, chUrl);
                chTitle = num ? `Chapter ${num}` : 'Chapter';
            }
            const chDate = cleanText(m[3] || '-');

            return {
                id: chUrl,
                title: chTitle,
                endpoint: chUrl,
                date: chDate || '-'
            };
        });

        // urutan: situs biasanya chapter terbaru di atas; KonMik biasanya tampilkan terbaru dulu → biarkan

        return {
            title: title || 'Untitled',
            cover_url: fullUrl(cover),
            description: description,
            author: author,
            artist: artist,
            rating: '0',
            views: '-',
            genres: genres,
            chapters: chapters
        };
    },

    /**
     * Ambil URL gambar halaman chapter.
     * endpoint = URL chapter penuh
     */
    async getChapterImages(endpoint) {
        if (!endpoint) return [];

        let url = endpoint;
        if (!url.startsWith('http')) {
            url = url.startsWith('/') ? `${BASE}${url}` : `${BASE}/${url}`;
        }

        const html = await fetchHtml(url);

        // Pattern dari Kotatsu: img[alt*=Chapter], ambil onError src atau data-lazy-src / src
        const imgRegex = /<img[^>]*alt=['"][^'"]*Chapter[^'"]*['"][^>]*>/gi;
        const imgTags = html.match(imgRegex) || [];

        const images = [];
        const seen = new Set();

        for (const tag of imgTags) {
            // prioritas: onError src='...'  → data-lazy-src → data-src → src (bukan placeholder)
            let src =
                extractMatch(/on[Ee]rror=['"][^'"]*src=['"]([^'"]+)['"]/i, tag) ||
                extractMatch(/data-lazy-src=['"]([^'"]+)['"]/i, tag) ||
                extractMatch(/data-src=['"]([^'"]+)['"]/i, tag) ||
                extractMatch(/src=['"]([^'"]+)['"]/i, tag);

            if (!src || src.startsWith('data:') || src.includes('placeholder') || src.includes('loading')) {
                continue;
            }

            src = fullUrl(src);
            if (seen.has(src)) continue;
            seen.add(src);
            images.push(src);
        }

        // fallback: semua img di area reader yang mengandung /media/ atau chapter
        if (images.length === 0) {
            const allImgs = extractAll(/<img[^>]+(?:data-lazy-src|data-src|src)=['"]([^'"]+)['"]/gi, html);
            for (const m of allImgs) {
                let src = m[1];
                if (!src || src.startsWith('data:') || src.includes('placeholder') || src.includes('Ikon-HD')) continue;
                if (!src.includes('/media/') && !src.includes('chapter') && !/\.(jpg|jpeg|png|webp)/i.test(src)) continue;
                src = fullUrl(src);
                if (seen.has(src)) continue;
                seen.add(src);
                images.push(src);
            }
        }

        return images;
    }
};
