const ReadingCatalogs = (() => {
  // Адаптеры основаны на форматах каталогов полки Вики.
  const proxy = "https://functions.yandexcloud.net/d4efieb52ktma35trjc9";
  const names = { fantlab: "FantLab", litres: "Литрес", openlibrary: "Open Library" };
  const pageOrigins = { litres: "https://www.litres.ru", openlibrary: "https://openlibrary.org" };
  const imageOrigins = { fantlab: "https://fantlab.ru", litres: "https://cdn.litres.ru", openlibrary: "https://covers.openlibrary.org" };
  const types = new Set(["novel", "story", "shortstory", "novella", "collection", "epic", "fairy-tale",
    "documental", "comix", "popular"]);
  const retelling = /^(ключевые идеи|саммари|кратко\s*[:.]|краткое (содержание|изложение)|инфографика|конспект|обзор книги|summary|workbook)|\.\s*кратко$|\(краткое изложение\)/i;
  const junk = /^(summary|workbook|study guide|analysis of|paperback\s*[-–])|summary (and|review)|collection set/i;

  function safeUrl(value, origin) {
    if (!value || !origin) return null;
    try {
      const url = new URL(value);
      return url.origin === origin && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }

  const source = id => String(id).split(":")[0];
  const imageUrl = value => Object.values(imageOrigins).map(origin => safeUrl(value, origin)).find(Boolean) || null;
  const bookUrl = (id, value) => /^\d+$/.test(id) ? "https://fantlab.ru/work" + id : safeUrl(value, pageOrigins[source(id)]);

  const sources = {
    fantlab: {
      url: q => "https://api.fantlab.ru/search-works?q=" + encodeURIComponent(q) + "&page=1",
      parse: d => (d?.matches ?? []).filter(m => Number(m.work_id) > 0 && types.has(m.name_eng) && (m.rusname || m.name)).map(m => {
        const pic = m.pic_edition_id || m.pic_edition_id_auto;
        return { fantlab: m.work_id, title: m.rusname || m.name, authors: (m.all_autor_rusname || m.autor_rusname || "").split(/,\s*/).filter(Boolean),
          year: m.year, image: pic ? "https://fantlab.ru/images/editions/big/" + pic : null };
      }),
    },
    litres: {
      url: q => {
        const url = "https://api.litres.ru/foundation/api/search?q=" + encodeURIComponent(q) + "&types=text_book&limit=12";
        return proxy + "?u=" + encodeURIComponent(url);
      },
      parse: d => (d?.payload?.data ?? []).map(row => row.instance ?? row)
        .filter(b => /^\d+$/.test(b?.id) && b.title && !retelling.test(b.title))
        .map(b => ({ key: "litres:" + b.id, title: b.title,
          authors: (b.persons ?? []).filter(p => p.role === "author").map(p => p.full_name).filter(Boolean),
          year: /^\d{4}/.exec(b.date_written_at)?.[0],
          image: b.cover_url ? imageUrl(imageOrigins.litres + b.cover_url.replace("/pub/c/cover/", "/pub/c/cover_200/")) : null,
          url: b.url ? bookUrl("litres:", pageOrigins.litres + b.url) : null })),
    },
    openlibrary: {
      url: q => "https://openlibrary.org/search.json?q=" + encodeURIComponent(q) +
        "&limit=12&fields=key,title,author_name,first_publish_year,cover_i",
      parse: d => (d?.docs ?? []).filter(b => /^(?:\/works\/)?OL\d+W$/.test(b?.key) && b.title && !junk.test(b.title))
        .map(b => {
          const id = b.key.replace("/works/", "");
          return { key: "openlibrary:" + id, title: b.title, authors: b.author_name ?? [],
            year: b.first_publish_year, image: Number(b.cover_i) > 0 ? imageOrigins.openlibrary + "/b/id/" + b.cover_i + "-M.jpg" : null,
            url: pageOrigins.openlibrary + "/works/" + id };
        }),
    },
  };
  const forQuery = q => /[а-яё]/i.test(q) ? ["fantlab", "litres"] : ["fantlab", "openlibrary"];
  const norm = s => s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const head = s => norm(s.split(/[:(]|(?<!\.)\.(?!\.)/)[0]).replace(/^(the|a|an) /, "");
  const authorNames = b => b.authors.map(name => norm(name).split(" ").sort().join(" ")).filter(Boolean);
  const sameBook = (a, b) => {
    if (head(a.title) !== head(b.title)) return false;
    const an = authorNames(a), bn = authorNames(b);
    return an.length && bn.length ? an.some(name => bn.includes(name)) : norm(a.title) === norm(b.title);
  };
  function rank(b, q) {
    const title = norm(b.title), author = norm(b.authors.join(" "));
    if (title === q || head(b.title) === q) return 100;
    if (title.startsWith(q + " ")) return 90;
    if (author.includes(q)) return 80;
    const words = (title + " " + author).split(" ");
    return q.split(" ").filter(w => words.some(x => x.startsWith(w.length >= 5 ? w.slice(0, -2) : w))).length;
  }

  function merge(results, q) {
    const books = [];
    q = norm(q);
    for (const [name, list] of Object.entries(results)) {
      for (const b of list) {
        const prev = books.find(item => sameBook(item, b));
        if (prev) {
          if (!prev.catalogs.includes(name)) prev.catalogs.push(name);
          prev.image ||= b.image;
          if (!prev.authors.length) prev.authors = b.authors;
        } else books.push({ ...b, catalogs: [name], score: rank(b, q) });
      }
    }
    return books.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  return { names, sources, forQuery, merge, sameBook, bookUrl, imageUrl };
})();

if (typeof module !== "undefined") module.exports = ReadingCatalogs;
