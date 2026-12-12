// ID: ext_alterkaiscans
// NAME: Alterkai Scans
// TYPE: comic
// VERSION: 1.0.0
// COLOR: #6366F1
// ICON: https://www.google.com/s2/favicons?domain=alterkaiscans.my.id&sz=128
// REFERER: https://alterkaiscans.my.id/

var KonmikExtension = (function () {
  var BASE = 'https://alterkaiscans.my.id';
  var CDN = 'https://cdn3.alterkaiscans.my.id/komikdex-uploads/';

  function makeHeaders() {
    return {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      'Referer': BASE + '/',
      'Accept': 'application/json, */*'
    };
  }

  function resolveImg(path) {
    if (!path) return '';
    var s = String(path).trim();
    if (s.indexOf('http://') === 0 || s.indexOf('https://') === 0) return s;
    if (s.charAt(0) === '/') s = s.substring(1);
    return CDN + s;
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
  }

  async function getJson(url) {
    var res = await fetch(url, { headers: makeHeaders() });
    var text = await res.text();
    if (!text) throw new Error('Empty response');
    return JSON.parse(text);
  }

  async function getList(page, query, filters) {
    page = page || 1;
    var url = BASE + '/api/manga?page=' + page + '&limit=20';
    if (query && String(query).trim().length > 0) {
      url += '&search=' + encodeURIComponent(String(query).trim());
    }

    var json = await getJson(url);
    var items = (json && json.data && Array.isArray(json.data.data)) ? json.data.data : [];

    return {
      manga_list: items.map(function (item) {
        var coverPath = (Array.isArray(item.covers) && item.covers.length > 0) ? item.covers[0] : '';
        var latestCh = '';
        if (item.latestChapter) {
          latestCh = item.latestChapter.title || (item.latestChapter.number != null ? 'Ch. ' + item.latestChapter.number : '');
        }
        return {
          id: String(item.id || ''),
          title: String(item.title || ''),
          cover_url: resolveImg(coverPath),
          latest_chapter: String(latestCh),
          rating: item.rating != null ? String(item.rating) : '',
          views: (item._count && item._count.views != null) ? String(item._count.views) : ''
        };
      })
    };
  }

  async function getDetail(slug) {
    var cleanSlug = String(slug || '');
    if (cleanSlug.indexOf('http') === 0) {
      var parts = cleanSlug.replace(/\/+$/, '').split('/');
      cleanSlug = parts[parts.length - 1];
    }

    var json = await getJson(BASE + '/api/manga/' + encodeURIComponent(cleanSlug));
    var m = (json && json.data) ? json.data : null;
    if (!m || !m.id) throw new Error('Gagal memuat detail komik');

    var coverPath = (Array.isArray(m.covers) && m.covers.length > 0) ? m.covers[0] : '';
    var chapters = (Array.isArray(m.chapters) ? m.chapters : []).map(function (ch) {
      var chTitle = ch.title || (ch.number != null ? 'Ch. ' + ch.number : 'Chapter');
      return {
        id: String(ch.id || ''),
        title: String(chTitle),
        endpoint: String(ch.id || ''),
        date: formatDate(ch.createdAt)
      };
    });

    // Terbaru di atas
    chapters.reverse();

    return {
      title: String(m.title || ''),
      cover_url: resolveImg(coverPath),
      description: String(m.description || ''),
      author: (m.author && m.author.name) ? String(m.author.name) : '',
      artist: '',
      rating: m.rating != null ? String(m.rating) : '',
      views: (m._count && m._count.views != null) ? String(m._count.views) : '',
      genres: Array.isArray(m.genres) ? m.genres : [],
      chapters: chapters
    };
  }

  async function getChapterImages(endpoint) {
    var cleanId = String(endpoint || '');
    if (cleanId.indexOf('http') === 0) {
      var parts = cleanId.replace(/\/+$/, '').split('/');
      cleanId = parts[parts.length - 1];
    }

    var json = await getJson(BASE + '/api/chapters/' + encodeURIComponent(cleanId));
    var ch = (json && json.data) ? json.data : null;
    var imgs = (ch && Array.isArray(ch.images)) ? ch.images : [];
    return imgs.map(resolveImg).filter(function (u) { return u.length > 0; });
  }

  return {
    getList: getList,
    getDetail: getDetail,
    getChapterImages: getChapterImages
  };
})();
