// ID: ext_kumapoi
// NAME: Kumapoi
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #e6758f
// ICON: https://kumapoi.cc/uploads/branding/favicon-1796631158148-34d3388de543.png
// REFERER: https://kumapoi.cc/

/**
 * Ekstensi KonMik untuk Kumapoi (https://kumapoi.cc/, kumapoi.info
 * me-redirect ke sini). Situsnya SPA dengan API JSON same-origin:
 *   GET /api/latest?page=&limit=&q=&genre=&type=&status=  (katalog/cari)
 *   GET /api/bootstrap                                     (populer)
 *   GET /api/series/{slug}                                 (detail+chapter)
 *   GET /api/read/{slug}/{chapterNumber}                   (gambar)
 * Gambar chapter ada di CDN dan bisa dimuat tanpa cookie/Referer khusus.
 */

var KonmikExtension = (function () {
  var BASE = 'https://kumapoi.cc';
  var PAGE_SIZE = 24;

  var headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Referer': BASE + '/',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
  };

  async function fetchJson(url) {
    var res = await fetch(url, { headers: headers });
    var text = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' untuk ' + url);
    return JSON.parse(text);
  }

  function fullUrl(path) {
    if (!path) return '';
    var p = String(path);
    if (p.indexOf('http://') === 0 || p.indexOf('https://') === 0) return p;
    if (p.indexOf('//') === 0) return 'https:' + p;
    return BASE + (p.charAt(0) === '/' ? '' : '/') + p;
  }

  function extractSlug(slugOrUrl) {
    if (!slugOrUrl) return '';
    var s = String(slugOrUrl);
    var m = s.match(/\/(?:manga|series)\/([^\/\?#]+)/i);
    if (m) return m[1];
    return s.replace(/\/+$/, '').split('/').pop() || s;
  }

  function latestChapter(item) {
    // /api/latest: latest_chapters berupa string mirip
    // "[{'id': 1, 'chapter_number': '45', ...}]"
    if (item.latest_chapters) {
      var m = String(item.latest_chapters).match(/chapter_number['"]?\s*:\s*['"]([^'"]+)['"]/);
      if (m) return 'Ch. ' + m[1];
    }
    if (item.latest_chapter) return 'Ch. ' + item.latest_chapter;
    if (item.total_chapters) return 'Ch. ' + item.total_chapters;
    return '';
  }

  function mapItem(item) {
    return {
      id: item.slug,
      title: item.title || 'Untitled',
      cover_url: fullUrl(item.cover_image),
      latest_chapter: latestChapter(item),
      rating: item.rating ? String(item.rating) : '0',
      views: item.views !== undefined && item.views !== null ? String(item.views) : '-',
    };
  }

  async function getList(page, query, filters) {
    page = page || 1;
    var q = query && String(query).trim() ? String(query).trim() : '';
    var sort = filters && filters.sort ? String(filters.sort).toLowerCase() : 'latest';

    // API katalog tidak punya parameter sort; daftar populer diambil
    // dari /api/bootstrap (hanya satu halaman).
    if (!q && (sort === 'popular' || sort === 'popularity' || sort === 'trending')) {
      if (page > 1) return { manga_list: [] };
      var boot = await fetchJson(BASE + '/api/bootstrap');
      var seen = {};
      var list = [];
      var pools = [];
      if (boot.popularSidebar && Array.isArray(boot.popularSidebar.all)) pools.push(boot.popularSidebar.all);
      if (Array.isArray(boot.popularToday)) pools.push(boot.popularToday);
      if (Array.isArray(boot.featured)) pools.push(boot.featured);
      pools.forEach(function (pool) {
        pool.forEach(function (item) {
          if (item && item.slug && !seen[item.slug]) {
            seen[item.slug] = true;
            list.push(mapItem(item));
          }
        });
      });
      return { manga_list: list };
    }

    var url = BASE + '/api/latest?page=' + page + '&limit=' + PAGE_SIZE;
    if (q) url += '&q=' + encodeURIComponent(q);
    if (filters && filters.genre) url += '&genre=' + encodeURIComponent(String(filters.genre));
    if (filters && filters.type && String(filters.type).toLowerCase() !== 'all') {
      url += '&type=' + encodeURIComponent(String(filters.type));
    }
    if (filters && filters.status && String(filters.status).toLowerCase() !== 'all') {
      url += '&status=' + encodeURIComponent(String(filters.status));
    }

    var json = await fetchJson(url);
    var items = (json && Array.isArray(json.items)) ? json.items : [];
    return {
      manga_list: items.filter(function (item) { return item && item.slug; }).map(mapItem),
    };
  }

  async function getDetail(slug) {
    var clean = extractSlug(slug);
    var json = await fetchJson(BASE + '/api/series/' + encodeURIComponent(clean));
    var series = (json && json.series) || {};
    var rawChapters = (json && Array.isArray(json.chapters)) ? json.chapters : [];

    // API mengembalikan chapter terbaru dulu; samakan dengan ekstensi
    // komik lain di repo ini (terbaru di atas). Urutkan eksplisit agar
    // tidak bergantung pada urutan server.
    var chapters = rawChapters
      .filter(function (ch) { return ch && ch.chapter_number !== undefined && ch.chapter_number !== null; })
      .map(function (ch) {
        var num = String(ch.chapter_number);
        return {
          id: clean + '|' + num,
          title: ch.title || ('Chapter ' + num),
          endpoint: clean + '|' + num,
          date: ch.published_at ? String(ch.published_at).slice(0, 10) : '-',
          _num: parseFloat(num) || 0,
        };
      })
      .sort(function (a, b) { return b._num - a._num; })
      .map(function (ch) {
        return { id: ch.id, title: ch.title, endpoint: ch.endpoint, date: ch.date };
      });

    var genres = [];
    if (series.genres) {
      genres = String(series.genres).split(',').map(function (g) { return g.trim(); }).filter(Boolean);
    }

    return {
      title: series.title || clean,
      cover_url: fullUrl(series.cover_image),
      description: series.synopsis || 'Tidak ada deskripsi.',
      author: series.author || 'Unknown',
      artist: series.artist || series.author || 'Unknown',
      rating: series.rating ? String(series.rating) : '0',
      views: series.views !== undefined && series.views !== null ? String(series.views) : '-',
      genres: genres,
      chapters: chapters,
    };
  }

  async function getChapterImages(endpoint) {
    if (!endpoint) return [];
    var s = String(endpoint);
    var slug = '';
    var chapterNumber = '';
    var m = s.match(/\/read\/([^\/\?#]+)\/(?:chapter-)?([^\/\?#]+)/i);
    if (m) {
      slug = m[1];
      chapterNumber = m[2];
    } else if (s.indexOf('|') !== -1) {
      var parts = s.split('|');
      slug = parts[0] || '';
      chapterNumber = parts[1] || '';
    }
    if (!slug || !chapterNumber) return [];

    var json = await fetchJson(
      BASE + '/api/read/' + encodeURIComponent(slug) + '/' + encodeURIComponent(chapterNumber)
    );
    var images = (json && json.chapter && Array.isArray(json.chapter.images))
      ? json.chapter.images
      : [];
    return images.map(function (img) {
      if (!img) return '';
      return fullUrl(typeof img === 'string' ? img : (img.url || img.src || ''));
    }).filter(Boolean);
  }

  return { getList: getList, getDetail: getDetail, getChapterImages: getChapterImages };
})();
