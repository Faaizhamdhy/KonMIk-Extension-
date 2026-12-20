// ID: ext_novel_wattpad
// NAME: Wattpad
// TYPE: novel
// VERSION: 1.0.4
// COLOR: #FF500A
// ICON: https://www.google.com/s2/favicons?domain=wattpad.com&sz=128
// REFERER: https://www.wattpad.com/

var KonmikExtension = (function () {
  var BASE = 'https://www.wattpad.com';
  var PROXY = 'https://api.konkon.id/proxy?url=';

  function makeHeaders(accept) {
    return {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': BASE + '/',
      'Accept': accept || 'application/json'
    };
  }

  function fixJson(text) {
    var out = '';
    var inStr = false;
    var esc = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      var cc = text.charCodeAt(i);
      if (esc) { out += c; esc = false; continue; }
      if (c === '\\') { out += c; esc = true; continue; }
      if (c === '"') { inStr = !inStr; out += c; continue; }
      if (inStr && cc < 32) {
        if (cc === 9) out += '\\t';
        else if (cc === 10) out += '\\n';
        else if (cc === 13) out += '\\r';
        else out += '\\u00' + (cc < 16 ? '0' : '') + cc.toString(16);
        continue;
      }
      out += c;
    }
    return out;
  }

  function safeJsonParse(text) {
    var t = text ? text.replace(/^\uFEFF/, '').trim() : '';
    if (!t) throw new Error('Empty response');
    return JSON.parse(fixJson(t));
  }

  function extractId(input) {
    if (!input) return '';
    var s = String(input).trim();
    if (s.indexOf('ext_novel_wattpad_') === 0) {
      s = s.substring('ext_novel_wattpad_'.length);
    }
    var m = s.match(/\/story\/(\d+)/) || s.match(/\/(\d+)(?:-|$)/) || s.match(/^(\d+)$/);
    if (m) return m[1];
    var num = s.match(/(\d{5,})/);
    return num ? num[1] : s;
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
  }

  async function smartFetchText(url, accept) {
    var headers = makeHeaders(accept);
    try {
      var res = await fetch(url, { headers: headers });
      if (res && res.ok) {
        var text = await res.text();
        if (text && text.trim().length > 0) {
          var first = text.trim().charAt(0);
          if (accept === 'application/json' && first !== '{' && first !== '[') {
            throw new Error('Non-JSON response');
          }
          return text;
        }
      }
    } catch (e) {}

    // Fallback ke KonMik Proxy jika koneksi langsung diblokir ISP / CloudFront
    var proxyRes = await fetch(PROXY + encodeURIComponent(url), { headers: headers });
    if (!proxyRes || !proxyRes.ok) {
      throw new Error('HTTP ' + (proxyRes ? proxyRes.status : 'Error'));
    }
    var proxyText = await proxyRes.text();
    if (!proxyText) throw new Error('Empty response');
    return proxyText;
  }

  async function getJson(url) {
    var text = await smartFetchText(url, 'application/json');
    return safeJsonParse(text);
  }

  async function getList(page, query, filters) {
    page = page || 1;
    var limit = 20;
    var offset = (page - 1) * limit;
    var q = (query && String(query).trim().length > 0) ? String(query).trim() : '';
    var fields = '&fields=stories(id,title,cover,completed,numParts)';
    var url = '';

    if (q) {
      url = BASE + '/api/v3/stories?query=' + encodeURIComponent(q) + '&limit=' + limit + '&offset=' + offset + fields;
    } else {
      var sort = (filters && filters.sort) ? filters.sort : 'popular';
      var filterParam = sort === 'latest' ? 'new' : 'hot';
      url = BASE + '/api/v3/stories?filter=' + filterParam + '&language=20&limit=' + limit + '&offset=' + offset + fields;
    }

    var json = await getJson(url);
    var stories = (json && Array.isArray(json.stories)) ? json.stories : [];

    return stories.filter(function (s) {
      return s && (s.numParts == null || s.numParts > 0);
    }).map(function (s) {
      return {
        id: String(s.id || ''),
        slug: String(s.id || ''),
        title: String(s.title || ''),
        cover: String(s.cover || ''),
        source: 'ext_novel_wattpad',
        type: 'Web Novel',
        status: s.completed ? 'Completed' : 'Ongoing',
        latest_chapter: s.numParts ? (s.numParts + ' Part') : null
      };
    });
  }

  async function getDetail(slug) {
    var sid = extractId(slug);
    if (!sid) throw new Error('ID cerita Wattpad tidak valid');

    var baseDetailUrl = BASE + '/api/v3/stories/' + encodeURIComponent(sid);
    var url = baseDetailUrl + '?fields=id,title,description,cover,completed,tags,user(name,fullname),parts(id,title,createDate,modifyDate)';
    var d = await getJson(url);
    if (!d || !d.id) throw new Error('Gagal memuat detail cerita Wattpad');

    if (!Array.isArray(d.parts) || d.parts.length === 0) {
      try {
        var full = await getJson(baseDetailUrl);
        if (full && Array.isArray(full.parts) && full.parts.length > 0) {
          d = full;
        }
      } catch (e) {}
    }

    var author = '';
    if (d.user) {
      author = d.user.fullname || d.user.name || '';
    }

    var genres = Array.isArray(d.tags) ? d.tags.slice(0, 10) : [];
    if (genres.length === 0) genres.push('Web Novel');

    var rawParts = Array.isArray(d.parts) ? d.parts : [];
    var chapters = rawParts.map(function (p, idx) {
      var pTitle = p.title ? String(p.title) : ('Part ' + (idx + 1));
      return {
        id: idx + 1,
        title: pTitle,
        slug: String(p.id || ''),
        date: formatDate(p.modifyDate || p.createDate),
        chapter_number: 'Part ' + (idx + 1)
      };
    });

    return {
      title: String(d.title || ''),
      cover: String(d.cover || ''),
      synopsis: String(d.description || ''),
      author: String(author),
      type: 'Web Novel',
      status: d.completed ? 'Completed' : 'Ongoing',
      genres: genres,
      chapters: chapters
    };
  }

  async function getChapterContent(chapterSlug) {
    var pid = extractId(chapterSlug);
    if (!pid) throw new Error('ID part Wattpad tidak valid');

    var textUrl = BASE + '/apiv2/storytext?id=' + encodeURIComponent(pid);
    var metaUrl = BASE + '/api/v3/story_parts/' + encodeURIComponent(pid) + '?fields=id,title';

    var html = await smartFetchText(textUrl, 'text/html, text/plain, */*');

    var title = '';
    try {
      var meta = await getJson(metaUrl);
      if (meta && meta.title) title = String(meta.title);
    } catch (e) {}

    return {
      title: title,
      html: html || ''
    };
  }

  return {
    getList: getList,
    getDetail: getDetail,
    getChapterContent: getChapterContent
  };
})();
