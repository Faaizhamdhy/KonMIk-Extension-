// ID: ext_novel_konkon
// NAME: Konkon (Web Novel)
// TYPE: novel
// VERSION: 1.0.2
// COLOR: #79C994
// ICON: https://konkon.ink/icons/icon-192.png
// REFERER: https://konkon.ink/

/**
 * Ekstensi Novel KonMik untuk Konkon (https://konkon.ink/)
 * Mendukung katalog update terbaru, trending/populer, pencarian judul, info detail lengkap beserta bab per volume, dan pembaca bab (HTML & ilustrasi).
 */

var KonmikExtension = (function () {
  var API_BASE = "https://api-k.konkon.ink";
  var WEB_BASE = "https://konkon.ink";

  var defaultHeaders = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Origin": WEB_BASE,
    "Referer": WEB_BASE + "/"
  };

  function safeJsonParse(text) {
    if (!text) return {};
    var t = String(text).replace(/^\uFEFF/, "").trim();
    if (!t) return {};
    var out = "";
    var inStr = false;
    var esc = false;
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      var cc = t.charCodeAt(i);
      if (esc) { out += c; esc = false; continue; }
      if (c === "\\") { out += c; esc = true; continue; }
      if (c === '"') { inStr = !inStr; out += c; continue; }
      if (inStr && cc < 32) {
        if (cc === 9) out += "\\t";
        else if (cc === 10) out += "\\n";
        else if (cc === 13) out += "\\r";
        else out += "\\u00" + (cc < 16 ? "0" : "") + cc.toString(16);
        continue;
      }
      out += c;
    }
    try {
      return JSON.parse(out);
    } catch (_) {
      try {
        return JSON.parse(t);
      } catch (e) {
        return {};
      }
    }
  }

  function base64Encode(str) {
    if (!str || typeof str !== "string") return "";
    if (typeof btoa === "function") {
      try { return btoa(str); } catch (_) {}
    }
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var output = "";
    for (var block = 0, charCode, i = 0, map = chars;
         str.charAt(i | 0) || (map = "=", i % 1);
         output += map.charAt(63 & block >> 8 - i % 1 * 8)) {
      charCode = str.charCodeAt(i += 3/4);
      if (charCode > 0xFF) return "";
      block = block << 8 | charCode;
    }
    return output;
  }

  function buildCoverUrl(item) {
    if (!item) return WEB_BASE + "/images/default-cover.jpg";
    if (item.featured_image_url && typeof item.featured_image_url === "string" && item.featured_image_url.indexOf("http") === 0) {
      return item.featured_image_url;
    }
    var key = item.featured_image_thumb_medium_key || item.featured_image_thumb_small_key || item.featured_image_key || item.featured_image;
    if (!key) return WEB_BASE + "/images/default-cover.jpg";
    if (key.indexOf("http") === 0) return key;
    var b64 = base64Encode(key);
    if (!b64) return WEB_BASE + "/images/default-cover.jpg";
    return API_BASE + "/api/media/k/" + b64 + "?w=260&q=70&format=webp";
  }

  function cleanHtml(str) {
    if (!str) return "";
    return str
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  return {
    // 1. getList(page, query, filters)
    async getList(page, query, filters) {
      page = Math.max(1, Number(page) || 1);
      query = (query || "").trim();

      // Jika user memilih filter genre tertentu di explore
      if (!query && filters && filters.genre && filters.genre !== "Semua") {
        query = String(filters.genre).trim();
      }

      var url = "";
      if (query.length > 0) {
        url = API_BASE + "/api/public/search?q=" + encodeURIComponent(query) + "&page=" + page;
      } else {
        var sort = (filters && filters.sort) ? String(filters.sort).toLowerCase() : "latest";
        if ((sort === "popular" || sort === "trending") && page === 1) {
          url = API_BASE + "/api/public/novels_trending?limit=30";
        } else {
          url = API_BASE + "/api/public/latest-updates?page=" + page + "&per_page=20";
        }
      }

      var res = await fetch(url, { headers: defaultHeaders });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var text = await res.text();
      var json = safeJsonParse(text);

      var rawList = [];
      if (Array.isArray(json.results)) {
        rawList = json.results;
      } else if (Array.isArray(json.data)) {
        rawList = json.data;
      } else if (Array.isArray(json)) {
        rawList = json;
      }

      var result = [];
      for (var i = 0; i < rawList.length; i++) {
        var item = rawList[i];
        if (!item) continue;
        var slug = item.slug || String(item.id || "");
        if (!slug) continue;
        result.push({
          id: slug,
          slug: slug,
          title: item.title || slug,
          cover: buildCoverUrl(item),
          source: "ext_novel_konkon",
          type: "Web Novel",
          status: (item.novel_status || item.status || "Ongoing"),
          author: item.author_name || ""
        });
      }
      return result;
    },

    // 2. getDetail(slug)
    async getDetail(slug) {
      if (!slug) throw new Error("Slug is required");
      slug = String(slug).trim();
      if (slug.indexOf("ext_novel_konkon_") === 0) {
        slug = slug.substring("ext_novel_konkon_".length);
      }
      slug = slug.replace(/^https?:\/\/[^\/]+\/read\//i, "").replace(/\/+$/, "");

      var url = API_BASE + "/api/public/novels/" + encodeURIComponent(slug) + "?per_page=500";
      var res = await fetch(url, { headers: defaultHeaders });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var text = await res.text();
      var json = safeJsonParse(text);
      var novel = (json && json.data) ? json.data : json;

      var allChapters = [];
      var volumes = Array.isArray(novel.volumes) ? novel.volumes : [];
      volumes.sort(function (a, b) {
        return (Number(a.order) || 0) - (Number(b.order) || 0);
      });

      for (var v = 0; v < volumes.length; v++) {
        var vol = volumes[v];
        var vChapters = Array.isArray(vol.chapters) ? vol.chapters : [];
        vChapters.sort(function (a, b) {
          var orderA = (a.sort_order !== undefined && a.sort_order !== null) ? a.sort_order : ((a.order !== undefined && a.order !== null) ? a.order : a.id);
          var orderB = (b.sort_order !== undefined && b.sort_order !== null) ? b.sort_order : ((b.order !== undefined && b.order !== null) ? b.order : b.id);
          return (Number(orderA) || 0) - (Number(orderB) || 0);
        });
        for (var c = 0; c < vChapters.length; c++) {
          var ch = vChapters[c];
          if (ch.status && ch.status !== "published") continue;
          allChapters.push({
            id: ch.id,
            title: ch.title || ("Chapter " + (ch.order || "")),
            slug: String(ch.id),
            date: ch.created_at ? ch.created_at.split("T")[0] : "-",
            chapter_number: ch.title || ("Chapter " + (ch.order || "")),
            volume: vol.title || ""
          });
        }
      }

      var pagination = novel.chapters_pagination;
      if (pagination && pagination.last_page > 1) {
        for (var p = 2; p <= pagination.last_page && p <= 10; p++) {
          try {
            var nextRes = await fetch(API_BASE + "/api/public/novels/" + encodeURIComponent(slug) + "?page=" + p + "&per_page=500", { headers: defaultHeaders });
            if (nextRes.ok) {
              var nextText = await nextRes.text();
              var nextJson = safeJsonParse(nextText);
              var nextData = nextJson.data || nextJson;
              var nextVols = Array.isArray(nextData.volumes) ? nextData.volumes : [];
              for (var nv = 0; nv < nextVols.length; nv++) {
                var nextVol = nextVols[nv];
                var nextChapters = Array.isArray(nextVol.chapters) ? nextVol.chapters : [];
                for (var nc = 0; nc < nextChapters.length; nc++) {
                  var nextCh = nextChapters[nc];
                  if (nextCh.status && nextCh.status !== "published") continue;
                  allChapters.push({
                    id: nextCh.id,
                    title: nextCh.title || ("Chapter " + (nextCh.order || "")),
                    slug: String(nextCh.id),
                    date: nextCh.created_at ? nextCh.created_at.split("T")[0] : "-",
                    chapter_number: nextCh.title || ("Chapter " + (nextCh.order || "")),
                    volume: nextVol.title || ""
                  });
                }
              }
            }
          } catch (_) {}
        }
      }

      var rawGenres = Array.isArray(novel.genres)
        ? novel.genres.map(function (g) { return typeof g === "object" ? g.name : g; }).filter(Boolean)
        : ["Web Novel"];

      return {
        title: novel.title || slug,
        cover: buildCoverUrl(novel),
        synopsis: cleanHtml(novel.description || novel.tagline || "Tidak ada sinopsis."),
        author: novel.author_name || (novel.author ? novel.author.name : "Unknown"),
        type: "Web Novel",
        status: (novel.novel_status || novel.status || "Ongoing"),
        genres: rawGenres.length > 0 ? rawGenres : ["Web Novel"],
        chapters: allChapters
      };
    },

    // 3. getChapterContent(chapterSlug)
    async getChapterContent(chapterSlug) {
      if (!chapterSlug) throw new Error("Chapter slug is required");
      chapterSlug = String(chapterSlug).trim();
      var idMatch = chapterSlug.match(/\/chapter\/(\d+)/i) || chapterSlug.match(/^(\d+)/) || chapterSlug.match(/(\d+)/);
      var chapterId = idMatch ? idMatch[1] : chapterSlug;

      var url = API_BASE + "/api/public/chapters/" + chapterId;
      var res = await fetch(url, { headers: defaultHeaders });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var text = await res.text();
      var json = safeJsonParse(text);
      var data = (json && json.data) ? json.data : json;

      var html = (data.content || "").trim();
      if (!html) {
        if (data.is_locked || data.locked) {
          html = '<p style="text-align:center; color:#FF9800;"><em>🔒 Bab ini berbayar (' + (data.coin_amount || 0) + ' Coins) di situs resminya. Silakan buka akun Anda langsung di konkon.ink untuk membukanya.</em></p>';
        } else {
          html = "<p>Tidak ada teks di dalam bab ini.</p>";
        }
      } else if (html.indexOf("<p>") === -1 && html.indexOf("<div>") === -1) {
        html = html.split(/<br\s*\/?>\s*<br\s*\/?>|\n\n+/).map(function (p) { return "<p>" + p.trim() + "</p>"; }).join("");
      }

      return {
        title: data.title || ("Chapter " + chapterId),
        html: html
      };
    }
  };
})();
