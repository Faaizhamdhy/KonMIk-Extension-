// ID: ext_novel_konkon
// NAME: Konkon (Web Novel)
// TYPE: novel
// VERSION: 1.0.1
// COLOR: #79C994
// ICON: https://konkon.ink/icons/icon-192.png
// REFERER: https://konkon.ink/

/**
 * Ekstensi Novel KonMik untuk Konkon (https://konkon.ink/)
 * Mendukung katalog update terbaru, trending, pencarian judul, info detail lengkap beserta bab per volume, dan pembaca bab (HTML & ilustrasi).
 */

var KonmikExtension = {
  baseUrl: "https://konkon.ink",
  apiBaseUrl: "https://api-k.konkon.ink",

  defaultHeaders: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Origin": "https://konkon.ink",
    "Referer": "https://konkon.ink/"
  },

  // 1. getList(page, query, filters)
  async getList(page, query, filters) {
    page = Math.max(1, Number(page) || 1);
    query = (query || "").trim();

    let url = "";
    if (query.length > 0) {
      url = `${this.apiBaseUrl}/api/public/search?q=${encodeURIComponent(query)}&page=${page}`;
    } else {
      const sort = (filters && filters.sort) ? filters.sort : "latest";
      if ((sort === "popular" || sort === "trending") && page === 1) {
        url = `${this.apiBaseUrl}/api/public/novels_trending?limit=30`;
      } else {
        url = `${this.apiBaseUrl}/api/public/latest-updates?page=${page}&per_page=20`;
      }
    }

    const res = await fetch(url, { headers: this.defaultHeaders });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const json = this._safeJsonParse(text);

    let rawList = [];
    if (Array.isArray(json.results)) {
      rawList = json.results;
    } else if (Array.isArray(json.data)) {
      rawList = json.data;
    } else if (Array.isArray(json)) {
      rawList = json;
    }

    return rawList.map(item => {
      const slug = item.slug || String(item.id);
      return {
        id: slug,
        slug: slug,
        title: item.title || slug,
        cover: this._buildCoverUrl(item),
        source: "ext_novel_konkon",
        type: "Web Novel",
        status: (item.novel_status || item.status || "Ongoing"),
        author: item.author_name || ""
      };
    });
  },

  // 2. getDetail(slug)
  async getDetail(slug) {
    if (!slug) throw new Error("Slug is required");
    slug = String(slug).trim();
    if (slug.startsWith("ext_novel_konkon_")) {
      slug = slug.substring("ext_novel_konkon_".length);
    }
    slug = slug.replace(/^https?:\/\/[^\/]+\/read\//i, "").replace(/\/+$/, "");

    const url = `${this.apiBaseUrl}/api/public/novels/${encodeURIComponent(slug)}?per_page=500`;
    const res = await fetch(url, { headers: this.defaultHeaders });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const json = this._safeJsonParse(text);
    const novel = (json && json.data) ? json.data : json;

    const allChapters = [];
    const volumes = Array.isArray(novel.volumes) ? novel.volumes : [];
    volumes.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

    for (const vol of volumes) {
      const vChapters = Array.isArray(vol.chapters) ? vol.chapters : [];
      vChapters.sort((a, b) => {
        const orderA = a.sort_order != null ? a.sort_order : (a.order != null ? a.order : a.id);
        const orderB = b.sort_order != null ? b.sort_order : (b.order != null ? b.order : b.id);
        return (Number(orderA) || 0) - (Number(orderB) || 0);
      });
      for (const ch of vChapters) {
        if (ch.status && ch.status !== "published") continue;
        allChapters.push({
          id: ch.id,
          title: ch.title || `Chapter ${ch.order || ""}`,
          slug: String(ch.id),
          date: ch.created_at ? ch.created_at.split("T")[0] : "-",
          chapter_number: ch.title || `Chapter ${ch.order || ""}`,
          volume: vol.title || ""
        });
      }
    }

    // Jika bab lebih dari 500 dan terdapat pagination
    const pagination = novel.chapters_pagination;
    if (pagination && pagination.last_page > 1) {
      for (let p = 2; p <= pagination.last_page && p <= 10; p++) {
        try {
          const nextRes = await fetch(`${this.apiBaseUrl}/api/public/novels/${encodeURIComponent(slug)}?page=${p}&per_page=500`, { headers: this.defaultHeaders });
          if (nextRes.ok) {
            const nextText = await nextRes.text();
            const nextJson = this._safeJsonParse(nextText);
            const nextData = nextJson.data || nextJson;
            const nextVols = Array.isArray(nextData.volumes) ? nextData.volumes : [];
            for (const vol of nextVols) {
              const vChapters = Array.isArray(vol.chapters) ? vol.chapters : [];
              for (const ch of vChapters) {
                if (ch.status && ch.status !== "published") continue;
                allChapters.push({
                  id: ch.id,
                  title: ch.title || `Chapter ${ch.order || ""}`,
                  slug: String(ch.id),
                  date: ch.created_at ? ch.created_at.split("T")[0] : "-",
                  chapter_number: ch.title || `Chapter ${ch.order || ""}`,
                  volume: vol.title || ""
                });
              }
            }
          }
        } catch (_) {}
      }
    }

    const rawGenres = Array.isArray(novel.genres)
      ? novel.genres.map(g => (typeof g === "object" ? g.name : g)).filter(Boolean)
      : ["Web Novel"];

    return {
      title: novel.title || slug,
      cover: this._buildCoverUrl(novel),
      synopsis: this._cleanHtml(novel.description || novel.tagline || "Tidak ada sinopsis."),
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
    const idMatch = chapterSlug.match(/\/chapter\/(\d+)/i) || chapterSlug.match(/^(\d+)/) || chapterSlug.match(/(\d+)/);
    const chapterId = idMatch ? idMatch[1] : chapterSlug;

    const url = `${this.apiBaseUrl}/api/public/chapters/${chapterId}`;
    const res = await fetch(url, { headers: this.defaultHeaders });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const json = this._safeJsonParse(text);
    const data = (json && json.data) ? json.data : json;

    let html = (data.content || "").trim();
    if (!html) {
      if (data.is_locked || data.locked) {
        html = `<p style="text-align:center; color:#FF9800;"><em>🔒 Bab ini berbayar (${data.coin_amount || 0} Coins) di situs resminya. Silakan buka akun Anda langsung di konkon.ink untuk membukanya.</em></p>`;
      } else {
        html = "<p>Tidak ada teks di dalam bab ini.</p>";
      }
    } else if (!html.includes("<p>") && !html.includes("<div>")) {
      html = html.split(/<br\s*\/?>\s*<br\s*\/?>|\n\n+/).map(p => `<p>${p.trim()}</p>`).join("");
    }

    return {
      title: data.title || `Chapter ${chapterId}`,
      html: html
    };
  },

  _safeJsonParse(text) {
    if (!text) return {};
    var t = String(text).replace(/^\uFEFF/, '').trim();
    if (!t) return {};
    var out = '';
    var inStr = false;
    var esc = false;
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      var cc = t.charCodeAt(i);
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
    try {
      return JSON.parse(out);
    } catch (_) {
      try {
        return JSON.parse(t);
      } catch (e) {
        return {};
      }
    }
  },

  _base64Encode(str) {
    if (!str || typeof str !== "string") return "";
    if (typeof btoa === "function") {
      try { return btoa(str); } catch (_) {}
    }
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let output = "";
    for (let block = 0, charCode, i = 0, map = chars;
         str.charAt(i | 0) || (map = "=", i % 1);
         output += map.charAt(63 & block >> 8 - i % 1 * 8)) {
      charCode = str.charCodeAt(i += 3/4);
      if (charCode > 0xFF) return "";
      block = block << 8 | charCode;
    }
    return output;
  },

  _buildCoverUrl(item) {
    if (!item) return `${this.baseUrl}/images/default-cover.jpg`;
    if (item.featured_image_url && typeof item.featured_image_url === "string" && item.featured_image_url.startsWith("http")) {
      return item.featured_image_url;
    }
    const key = item.featured_image_thumb_medium_key || item.featured_image_thumb_small_key || item.featured_image_key || item.featured_image;
    if (!key) return `${this.baseUrl}/images/default-cover.jpg`;
    if (key.startsWith("http")) return key;
    const b64 = this._base64Encode(key);
    if (!b64) return `${this.baseUrl}/images/default-cover.jpg`;
    return `${this.apiBaseUrl}/api/media/k/${b64}?w=260&q=70&format=webp`;
  },

  _cleanHtml(str) {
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
};
