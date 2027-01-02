// SPDX-License-Identifier: AGPL-3.0-or-later
// rapport.typ — RTTI rapport template (the reference's rtti_export.typ)
// Entry point: rapport-main.typ reads data.json (written by the Typst service) and calls
// #show: setup  then  #render(exam_info, student_data)
// exam_info : (name: string, global_max_points: number (may have a fraction), n_term: float,
//              uitleg_rtti: (R, T1, T2, I: string), grade_bins: 12 counts or none,
//              total: bool, optional: an "alleen puntentotaal" exam (F-37): no RTTI column,
//              uitleg or charts, and no leeradvies table without rows)
// Every number is calculated in the core (crates/maatwerk-grades); this template only draws it.
// student_data : array of (
//   name, student_nr, group, score, max_score, grade, grade_num (float or none),
//   grade_overridden (bool: grade overwritten by the teacher),
//   grade_only (bool: an overwritten grade without scores: no question table or RTTI charts),
//   ranking ("top10", "top20" or none), score_pct (whole percent or none), grade_bin (or none),
//   rtti_points (R, T1, T2, I: (scored, max, pct, share)),
//   vragen: array of (
//     label, rtti, rtti_color, score (or none), max,
//     class_avg, class_pct (both none without class results: "—", no diamond), dot_color
//   ),
//   onderwerpen, optional: (verdeeld: bool (the line about divided points),
//     rijen: array of (naam, vragen (their labels), score, max (points, one decimal), pct (whole),
//                      class_avg, class_pct (both none: "—", no diamond), dot_color)),
//   observaties: array of (icon, naam, uitleg),
//   leeradvies_rows: array of (cat, score_str, advies),
//   uitleg_rtti: (R, T1, T2, I: string), optional: this student's RTTI uitleg (a wiskunde test
//                of several subcategories: their own subcategory's, decision 188); default the
//                exam's
// )

#import "@preview/cetz:0.3.4": canvas, draw
#import "@preview/unify:0.8.0": num, unit, qty

// ── Input guards (port; quirks T26, T11/T27) ───────────────────────────────────
// One bad value must not break the rapport for the whole class. A score that is not a number
// counts as not entered, and a colour that is not a hex colour is drawn in the grey of a
// not-entered score, as `assembleVragen` does on the data side.
#let _hex_color = regex("^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
#let _color(s) = if type(s) == str and s.match(_hex_color) != none { rgb(s) } else { rgb("#b0b8c1") }
#let _guard_vraag(q) = {
  if q.score != none and type(q.score) != int and type(q.score) != float { q.score = none }
  q
}
// Markup with an odd number of unescaped `$` gets those escaped and a red warning, as
// `sanitizeTypstMarkup` in ui/src/domain/rapport.ts does. An escape (`\` plus any character, so
// `\$` and `\\`) is matched first and kept. Guarded text has no unescaped `$` left, so guarding
// it again changes nothing.
#let _escape_or_dollar = regex("\\\\.|\\$")
#let _guard_markup(s) = {
  let dollars = s.matches(_escape_or_dollar).filter(m => m.text == "$").len()
  if calc.odd(dollars) {
    "#text(fill: red, weight: \"bold\")[\\$-teken niet gesloten — controleer de tekst: ] " + s.replace(_escape_or_dollar, m => if m.text == "$" { "\\$" } else { m.text })
  } else { s }
}

// Numbers as the rest of the app shows them (quirks T6, T7): a decimal comma, at most two
// decimals, no float noise, no ".0". The reference printed `7.5` and truncated `1.5` to `1`.
#let _num(x) = {
  if type(x) != int and type(x) != float { return str(x) }
  let r = calc.round(float(x), digits: 2)
  if r == calc.trunc(r) { str(int(r)) } else { str(r).replace(".", ",") }
}
// A value of a cijferbepaling: as `_num`, and one decimal at least ("N=1,0").
#let _num1(x) = { let s = _num(x); if "," in s { s } else { s + ",0" } }
#let _has_fraction(x) = type(x) == float and x != calc.trunc(x)

// Per-student footer state (updated at the start of each student in render): the footer text
// and the student's index, which finds the student's end marker for the page total (T8).
#let _footer = state("rapport-footer", none)

// ── Document setup ─────────────────────────────────────────────────────────────
#let setup(body, watermark: true) = {
  set page(
    margin: 2cm,
    // T4: without the school's watermark the rapport has none (the reference failed).
    background: if watermark { place(
      bottom + right,
      dx: -0.5cm,
      dy: -0.5cm,
      box(width: 3.5cm, height: 3.5cm, clip: true)[
        #image("/data/afbeeldingen/school-watermerk.svg", width: 3.5cm, height: 3.5cm, fit: "contain")
        #place(top + left, rect(width: 3.5cm, height: 3.5cm, fill: white.transparentize(20%)))
      ]
    ) },
    footer: context {
      let f = _footer.get()
      if f == none { return }
      let pg = counter(page).get().first()
      // T8: the student's own page count (the reference always printed "/ 2"), rounded up to
      // even because a student with three pages gets an empty fourth (F-13, duplex).
      let ends = query(<rapport-student-end>).filter(m => m.value == f.idx)
      let last = if ends.len() > 0 { counter(page).at(ends.first().location()).first() } else { pg }
      // The empty rubric (step 51) counts its real pages: it is not padded for duplex.
      let total = if f.at("even", default: true) { calc.max(pg, calc.ceil(last / 2) * 2) } else { last }
      set text(style: "italic", fill: gray.darken(20%), size: 8pt)
      place(left, [#pg / #total])
      align(center, f.text)
    }
  )
  // Fonts ship in include/fonts (passed to Typst with --font-path).
  // T25: Dutch, like the opdrachten (`lib.typ`): Dutch quotes and hyphenation rules.
  set text(font: "Source Serif 4", size: 10.5pt, lang: "nl")
  show math.equation: set text(font: "STIX Two Math")
  set heading(numbering: none)
  show heading.where(level: 1): it => block(
    below: 4pt,
    text(fill: rgb("#1a5276"), size: 13pt, weight: "bold", it.body)
  )
  show heading.where(level: 2): it => block(
    above: 2pt, below: 6pt,
    text(fill: rgb("#1a5276"), size: 11pt, weight: "regular", it.body)
  )
  // Decimal numbers in math: match both dot (7.2) and comma (7,2) variants,
  // normalise to comma, and return a text-mode content block so the comma
  // is NOT treated as a math comma (which would add auto thin-spacing).
  show math.equation: it => {
    show regex("[0-9]+[.,][0-9]+"): m => {
      let s = m.text.replace(".", ",")
      let i = s.position(",")
      [#s.slice(0, i),#h(0pt)#s.slice(i + 1)]
    }
    it
  }
  body
}

// ── Shared with the PO rapport (rapport-po.typ) ────────────────────────────────
// The italic grey label above a section.
#let section_label(body) = text(9pt, style: "italic", fill: gray.darken(30%), body)
// The tables: a line under the header, zebra rows.
#let zebra_stroke = (x, y) => if y == 0 { (bottom: 0.5pt + gray) } else { none }
#let zebra_fill = (x, y) => if y == 0 or calc.even(y) { white } else { rgb("#EDEEF0") }

// The start of a student's pages: page 1 and the footer text.
#let student_start(i, footer_text, even: true) = {
  counter(page).update(1)
  _footer.update((text: footer_text, idx: i, even: even))
}

// The end of a student's pages (`n` students in all).
#let student_end(i, n) = {
  [#metadata(i) <rapport-student-end>]
  // F-13: every student starts on an odd page, so a duplex print gives each student their
  // own sheets: three pages get an empty fourth.
  // The last student's padding asks where the end marker is: `here()` would be on the page
  // after its own pagebreak.
  if i < n - 1 { pagebreak(to: "odd") } else {
    context {
      let end = query(<rapport-student-end>).filter(m => m.value == i)
      if end.len() > 0 and calc.odd(end.first().location().page()) { pagebreak() }
    }
  }
}

// ── Lollipop chart ─────────────────────────────────────────────────────────────
// All x-coordinates are floats in cm (cetz default unit = 1 cm).
// Circle radii and stroke thickness use pt via Typst length values.

#let TRACK_W  = 8.0   // cm
#let TRACK_H  = 0.5   // cm
#let BL       = 0.25  // baseline y (vertical centre of canvas)
#let R_STU    = 0.141 // 4 pt in cm  (1 pt ≈ 0.0353 cm)
#let R_STU_HALF = 0.194 // 5.5 pt: room for "1,5" when the exam has half points (B-07)
#let R_CLS    = 0.106 // 3 pt in cm
#let OVERLAP  = 0.0   // distance below which class circle is raised

#let fmt1(x) = {
  // Format float to 1 decimal with comma, e.g. 1.4 → "1,4", 2.0 → "2,0"
  let r = calc.round(x, digits: 1)
  let s = str(r)
  let s1 = if "." in s { s } else { s + ".0" }
  s1.replace(".", ",")
}

// The score dots: larger only when the exam has half points (B-07), so "1,5" fits.
#let _dots(half) = if half { (r: R_STU_HALF, size: 6.5pt) } else { (r: R_STU, size: 7pt) }

// The scoretabel's scale: whole points from 0 to the largest question maximum, rounded up, so a
// fractional or zero maximum does not break the rapport (T10).
#let _scale_max(global_max) = {
  let gm = if type(global_max) == int or type(global_max) == float { global_max } else { 1 }
  calc.max(1, int(calc.ceil(gm)))
}

// `score_front`: the student's circle over the diamond, so that the score is always readable (the
// block Onderwerpen, M5 decision 159); in the scoretabel the diamond lies on top.
#let lollipop_track(q, global_max, dots, width: TRACK_W, score_front: false) = {
  let gm = float(_scale_max(global_max))
  let sx = if q.score == none { 0.0 } else { float(q.score) / gm * width }
  let mx = float(q.max)  / gm * width
  let ax = if q.class_avg == none { none } else { float(q.class_avg) / gm * width }

  let avg_y   = if ax != none and calc.abs(ax - sx) < OVERLAP { BL + 0.18 } else { BL }

  canvas(length: 1cm, {
    import draw: line, circle, rect, content

    // Invisible bounding box so the cell is always width × TRACK_H
    rect((0, 0), (width, TRACK_H), stroke: none, fill: none)

    // Dashed segment — from score (or 0 if not entered) to question maximum
    let dash_x = 0.0
    if dash_x < mx {
      line(
        (dash_x, BL), (mx, BL),
        stroke: (paint: gray.darken(20%), thickness: 0.8pt, dash: "dashed"),
      )
    }

    // Solid segment — from 0 to student score
    if q.score != none and q.score > 0 {
      line(
        (0.0, BL), (sx, BL),
        stroke: (paint: _color(q.dot_color), thickness: 1.2pt),
      )
    }

    // Draw an invisible circle at zero, to offset the entire drawing horizontally
    // This makes it so all lines have a circle at (0,0), so they all line up in the end
    // Kind of hacky, but it works
    circle(
      (0, BL), radius: dots.r,
      fill: none, stroke: none,
    )

    // Class average diamond ◇  (raised if it would overlap the student circle)
    let diamond = if ax != none {
      line(
        (ax, avg_y + R_CLS), (ax + R_CLS, avg_y),
        (ax, avg_y - R_CLS), (ax - R_CLS, avg_y),
        (ax, avg_y + R_CLS),
        fill: white, stroke: (paint: gray, thickness: 0.8pt),
        close: false,
      )
    }
    if score_front { diamond }

    // Student circle ● and score
    circle(
      (sx, BL), radius: dots.r,
      fill: _color(q.dot_color), stroke: none,
    )
    // Not entered: "0" in the toets rapport; the PO rapport passes "—" (review 24 n3).
    if q.score == none { content((sx, BL), text(white, dots.size, q.at("none_text", default: "0"))) }
    else { content((sx, BL), text(white, q.at("score_size", default: dots.size))[#_num(q.score)]) }

    if not score_front { diamond }
  })
}

// `rows`: the dots of the rows below, when these are not `dots`.
#let scale_track(global_max, dots, width: TRACK_W, rows: none) = {
  let gm = _scale_max(global_max)
  canvas(length: 1cm, {
    import draw: line, content, rect, circle

    rect((0, 0), (width, TRACK_H), stroke: none, fill: none)
    // As the invisible circle in `lollipop_track`: 0 at the same place as in the rows.
    if rows != none { circle((0, BL), radius: rows.r, fill: none, stroke: none) }

    // Baseline
    line(
      (0.0, BL), (width, BL),
      stroke: (paint: gray.lighten(40%), thickness: 0.5pt),
    )

    // Tick + label from 0 to global_max: every integer up to 10, then only the multiples of 2
    // (above 10), 5 (above 20) or 10 (above 100), so the circles do not overlap (user,
    // 2026-12-04). Both ends are always shown (23: 0, 5, 10, 15, 20, 23); a multiple whose circle
    // would touch the maximum's is left out (41: ..., 35, 41; review 47 M1, user's OK). The rows
    // below still show every score.
    let step = if gm > 100 { 10 } else if gm > 20 { 5 } else if gm > 10 { 2 } else { 1 }
    let x_of(v) = float(v) / float(gm) * width
    let ticks = range(0, gm + 1, step: step).filter(v =>
      v == 0 or v == gm or x_of(gm) - x_of(v) >= 2 * dots.r + 0.05)
    if calc.rem(gm, step) != 0 { ticks.push(gm) }
    for v in ticks {
      let x = float(v) / float(gm) * width
      line((x, BL - 0.1), (x, BL + 0.1), stroke: gray)
      circle((x, BL), radius: dots.r, fill: gray.darken(10%), stroke: none)
      content((x, BL), text(white, dots.size)[#v])
    }
  })
}

// `niveau`: the heading of the column with the levels; none (an "alleen puntentotaal" exam, or the
// taxonomie Geen) leaves the column out.
#let lollipop_chart(vragen, global_max, dots, niveau: "RTTI") = {
  let rtti = niveau != none
  section_label[Scoretabel]

  set text(size: 9pt)

  // Without that column its 1,4 cm goes to the first column ("Vraag").
  let cols = if rtti { (1.4cm, 1.4cm, 1.4cm, 1.4cm, TRACK_W * 1cm + 1cm, 2.4cm) } else { (2.8cm, 1.4cm, 1.4cm, TRACK_W * 1cm + 1cm, 2.4cm) }
  let keep(cells) = if rtti { cells } else { cells.slice(0, 1) + cells.slice(2) }
  table(
    columns: cols,
    align:   left + horizon,
    stroke:  zebra_stroke,
    fill:    zebra_fill,
    inset:   (x: 4pt, y: 0pt),

    // ── Header ──
    ..keep(([*Vraag*], [*#niveau*], [*B / D*], [*Jij (●)*], scale_track(global_max, dots), [*Gemiddeld (◇)*])),

    // ── Data rows ──
    ..vragen.map(q => {
      let score_str = if q.score == none {
        "N / " + _num(q.max)
      } else {
        _num(q.score) + " / " + _num(q.max)
      }
      let avg_str = if q.class_avg == none { "—" } else {
        fmt1(q.class_avg) + " / " + _num(q.max) + " (" + str(q.class_pct) + "%)"
      }
      let is_special = q.kind == "bonus" or q.kind == "diag"
      let muted = rgb("#9aa0ab")
      let bd_label = if q.kind == "bonus" { "Bonus" } else if q.kind == "diag" { "Diag." } else { "" }

      keep(if is_special {
        (
          text(fill: muted, style: "italic")[#q.label],
          text(fill: muted, style: "italic")[#q.rtti],
          text(fill: muted, style: "italic")[#bd_label],
          text(fill: muted, style: "italic")[#score_str],
          lollipop_track(q, global_max, dots),
          text(fill: muted, style: "italic")[#avg_str],
        )
      } else {
        (
          [#q.label],
          [#q.rtti],
          [],
          [#score_str],
          lollipop_track(q, global_max, dots),
          [#avg_str],
        )
      })
    }).flatten()
  )
}

// ── Onderwerpen (step M5.10, board 146 B; M5 decisions 57, 158 to 162) ─────────
// Drawn as the scoretabel, on the scale of points, but the two columns have only percentages.
// `dots`: one size for the exam, as in the scoretabel; the scale is that of these rows, and its
// markers always have the size for whole points (M5 decision 167).
// The track is shorter than there (5,4 cm): most names then fit on one line, and the numbers of four or
// five questions.
#let ONDERWERP_W = 5.4 // cm
#let NAAM_W = 4.4cm
#let onderwerpen_section(blok, dots) = {
  // With its table: a label alone at the end of a page says nothing.
  block(sticky: true, section_label[Onderwerpen])

  set text(size: 9pt)
  set table.cell(breakable: false)
  let gm = blok.rijen.fold(0, (a, r) => calc.max(a, r.max))
  let pct(p) = if p == none { [—] } else [#int(p)%]
  // Room above and below a text of two lines; a row of one line stays as high as in the scoretabel.
  let tekst(body) = table.cell(inset: (x: 4pt, y: 3.5pt), body)
  // Only a word that is wider than the column is broken.
  let naam(s) = context s.split(" ").map(w =>
    text(hyphenate: measure(w).width > NAAM_W - 8pt, w)).join(" ")
  table(
    columns: (NAAM_W, 1fr, 1.4cm, ONDERWERP_W * 1cm + 0.8cm, 1.6cm),
    align:   left + horizon,
    stroke:  zebra_stroke,
    fill:    zebra_fill,
    inset:   (x: 4pt, y: 0pt),

    // Repeated on the next page.
    table.header([*Onderwerp*], [*Vragen*], [*Jij (●)*], scale_track(gm, _dots(false), width: ONDERWERP_W, rows: dots), [*Gem. (◇)*]),

    ..blok.rijen.map(r => (
      tekst(naam(r.naam)),
      tekst[#r.vragen],
      pct(r.pct),
      lollipop_track(
        // "16,7" only fits the circle in smaller figures.
        r + (score_size: if _num(r.score).len() > 3 { 5pt } else { dots.size }),
        gm, dots, width: ONDERWERP_W, score_front: true,
      ),
      pct(r.class_pct),
    )).flatten()
  )
  if blok.verdeeld {
    text(8pt, fill: gray.darken(30%))[Een vraag met meer onderwerpen telt voor elk onderwerp een deel van de punten.]
  }
}

// ── Observations section ───────────────────────────────────────────────────────
#let obs_section(observaties) = {
  section_label[Observaties]
  v(0pt)

  if observaties.len() == 0 {
    [De docent heeft bij jou geen observaties genoteerd voor deze toets.]
  } else {
    set text(size: 9pt)
    table(
      columns: (1cm, 4cm, 1fr),
      align:   (center + horizon, left + horizon, left + horizon),
      stroke:  zebra_stroke,
      fill:    zebra_fill,
      inset:   (x: 4pt, y: 4pt),

      [*Afk.*], [*Observatie*], [*Korte uitleg*],

      ..observaties.map(o => (
        text(size: 12pt)[#o.icon],
        [#o.naam],
        [#o.uitleg],
      )).flatten()
    )
  }
}

// ── Shared eval scope for markup fields (num/unit/qty with Dutch defaults) ─────
#let _eval_scope = (
  num: num.with(thousandsep: " "),
  unit: unit.with(per: "fraction-short"),
  qty: qty.with(per: "fraction-short", thousandsep: " "),
)

// ── Leeradvies section ─────────────────────────────────────────────────────────
#let leeradvies_section(rows) = {
  section_label[Leeradvies]

  set text(size: 9pt)
  table(
    // B-06: the score ("12,5 / 20 (63%)") fits on one line; it wrapped at 2 cm. 2,5 cm (user,
    // 2026-11-08): up to "99,5 / 99 (100%)" fits; a category of 100+ points wraps.
    columns: (1cm, 2.5cm, 1fr),
    align:   (center + horizon, left + horizon, left + horizon),
    stroke:  zebra_stroke,
    fill:    zebra_fill,
    inset:   (x: 4pt, y: 4pt),

    [*Cat.*], [*Score*], [*Leeradvies*],

    ..rows.map(r => (
      // A level has a score; an observatie has none, and an icon.
      if r.cat in ("R", "T1", "T2", "I") or r.score_str != "" {
        text(9pt)[#r.cat]
      } else {
        text(12pt)[#r.cat]
      },
      [#r.score_str],
      eval(_guard_markup(r.advies), mode: "markup", scope: _eval_scope),
    )).flatten()
  )
}

// ── Fill styles of the levels ──────────────────────────────────────────────────
// Each fill uses the RTTI color as background with a distinct hatch overlay
// so the charts remain distinguishable when printed in greyscale.
//   R  — solid green       (solid tone is already greyscale-distinct)
//   T1 — cyan  + horizontal white stripes  (—)
//   T2 — orange + diagonal white stripes   (╱)
//   I  — red   + crosshatch white stripes  (╳)
// OBIT has the same four, from low to high. Bloom has six: after the first, dots (teal) and, after
// the third, vertical stripes (violet) (M6 decision 64, board 167).

#let FILL_R = rgb("#3a9a4a")

#let FILL_T1 = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#2a9fc4"), width: 7pt, height: 7pt))
  #place(dy: 3.5pt, line(length: 7pt, stroke: (paint: white, thickness: 1.5pt)))
]

#let FILL_T2 = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#e0922f"), width: 7pt, height: 7pt))
  #place(line(start: (0pt, 7pt), end: (7pt, 0pt), stroke: (paint: white, thickness: 1.5pt)))
]

#let FILL_I = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#d24a45"), width: 7pt, height: 7pt))
  #place(line(start: (0pt, 7pt), end: (7pt, 0pt), stroke: (paint: white, thickness: 1.5pt)))
  #place(line(start: (0pt, 0pt), end: (7pt, 7pt), stroke: (paint: white, thickness: 1.5pt)))
]

#let FILL_STIPPEN = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#1f9e93"), width: 7pt, height: 7pt))
  #place(dx: 2.2pt, dy: 2.2pt, circle(radius: 1.3pt, fill: white))
]

#let FILL_VERTICAAL = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#7a62c9"), width: 7pt, height: 7pt))
  #place(dx: 3.5pt, line(angle: 90deg, length: 7pt, stroke: (paint: white, thickness: 1.5pt)))
]

#let FILL_HIST_HIGHLIGHT = tiling(size: (7pt, 7pt))[
  #place(rect(fill: rgb("#2980b9"), width: 7pt, height: 7pt))
  #place(line(start: (0pt, 7pt), end: (7pt, 0pt), stroke: (paint: white, thickness: 1.5pt)))
  #place(line(start: (0pt, 0pt), end: (7pt, 7pt), stroke: (paint: white, thickness: 1.5pt)))
]

// ── Levels ─────────────────────────────────────────────────────────────────────

// The levels of the toets from low to high, `(letter, naam, fill)`: RTTI without `niveaus` in the
// data; none for the taxonomie Geen.
#let _niveaus(exam_info) = {
  let vier = (FILL_R, FILL_T1, FILL_T2, FILL_I)
  let lijst = exam_info.at("niveaus", default: none)
  if lijst == none {
    lijst = (("R", "Reproductie"), ("T1", "Training"), ("T2", "Transfer"), ("I", "Inzicht"))
      .map(((letter, naam)) => (letter: letter, naam: naam))
  }
  let fills = if lijst.len() > 4 {
    (FILL_R, FILL_STIPPEN, FILL_T1, FILL_VERTICAAL, FILL_T2, FILL_I)
  } else { vier }
  lijst.enumerate().map(((i, n)) => (letter: n.letter, naam: n.naam, fill: fills.at(i)))
}

// Scored and max points per level: an array of tuples (letter, fill, scored_pts, max_pts).
#let niveau_summary(niveaus, points) = niveaus.map(n => {
  let p = points.at(n.letter)
  (n.letter, n.fill, float(p.scored), float(p.max))
})

// ── Pie chart: distribution of the max points over the levels ─────────────────
#let niveau_pie(totals, points, taxonomie) = {
  let total_max = totals.fold(0.0, (acc, t) => acc + t.at(3))
  if total_max == 0.0 { return [] }

  align(center)[
    #section_label[Verdeling #taxonomie deze toets]
    #v(4pt)
    #canvas(length: 1cm, {
      import draw: arc, circle, rect, content

      // Bounding box: 8 cm wide, 5.5 cm tall (y-up: 0 at bottom, 5.5 at top)
      rect((0, 0), (8, 5.5), stroke: none, fill: none)

      let cx = 2.7
      let cy = 2.9
      let r  = 2.2
      let angle = 90deg

      for t in totals {
        let (cat, fill, scored, maxpts) = t
        if maxpts <= 0.0 { continue }
        let sweep = (maxpts / total_max) * 360deg
        // cetz arc takes the starting point on the circumference, not the center.
        // Compute the circumference point at the current angle.
        let sx = cx + r * calc.cos(angle)
        let sy = cy + r * calc.sin(angle)
        arc(
          (sx, sy),
          start: angle,
          stop:  angle - sweep,
          radius: r,
          mode: "PIE",
          fill: fill,
          stroke: none,
        )
        angle -= sweep
      }

      // Thin outline around the full pie
      circle((cx, cy), radius: r, fill: none, stroke: (paint: gray.lighten(30%), thickness: 0.4pt))

      // Legend: colored swatch + "Cat (XX%)"
      let ly = if totals.len() > 4 { 4.525 } else { 3.8 }
      for t in totals {
        let (cat, fill, scored, maxpts) = t
        if maxpts <= 0.0 { continue }
        let pct_int = int(points.at(cat).share)
        rect((5.6, ly - 0.22), (6.1, ly + 0.22), fill: fill, stroke: (paint: gray, thickness: 0.3pt))
        content((6.25, ly), text(8pt)[#cat (#pct_int%)], anchor: "west")
        ly -= 0.65
      }
    })
  ]
}

// ── Bar chart: the student's score per level as percentage correct ────────────
#let niveau_bar(totals, points, titel) = {
  align(center)[
    #section_label(titel)
    #v(4pt)
    #canvas(length: 1cm, {
      import draw: rect, content, line

      let max_h = 4.0  // cm = 100 %

      // Bounding box
      rect((0, -0.6), (8, max_h + 0.7), stroke: none, fill: none)

      // Dashed gridlines at 25 %, 50 %, 75 %, 100 %
      for p in (25, 50, 75, 100) {
        let y = float(p) / 100.0 * max_h
        line(
          (0.5, y), (7.6, y),
          stroke: (paint: gray.lighten(50%), thickness: 0.4pt, dash: "dashed"),
        )
        content((0.4, y), text(7pt, fill: gray.darken(10%))[#str(p)%], anchor: "east")
      }

      // Baseline
      line((0.5, 0), (7.6, 0), stroke: (paint: gray.lighten(10%), thickness: 0.6pt))

      // Bars — evenly spaced within the canvas
      let zes = totals.len() > 4
      let bar_w = if zes { 0.85 } else { 1.2 }
      let x_starts = if zes { (0.65, 1.8, 2.95, 4.1, 5.25, 6.4) } else { (0.8, 2.4, 4.0, 5.6) }

      for (idx, t) in totals.enumerate() {
        let (cat, fill, scored, maxpts) = t
        let x0 = x_starts.at(idx)
        let x1 = x0 + bar_w
        let cx = (x0 + x1) / 2.0

        if maxpts <= 0.0 {
          // Category not present in this exam
          rect((x0, 0), (x1, 2.0), fill: gray.lighten(50%), stroke: none)
          content((cx, 2.22), text(8pt, fill: gray)[NVT], anchor: "south")
        } else {
          let pct     = scored / maxpts
          let bar_h   = pct * max_h
          let pct_int = int(points.at(cat).pct)
          rect((x0, 0), (x1, bar_h), fill: fill, stroke: none)
          content(
            (cx, bar_h + 0.15),
            text(8pt)[#pct_int%],
            anchor: "south",
          )
        }

        // Category label below baseline
        content((cx, -0.15), text(8pt)[#cat], anchor: "north")
      }
    })
  ]
}

// ── Uitleg of the levels ───────────────────────────────────────────────────────
#let niveau_uitleg_section(niveaus, uitleg, titel) = {
  let cats = niveaus.map(n => (n.letter, n.naam, uitleg.at(n.letter)))

  section_label(titel)

  set text(size: 9pt)
  table(
    columns: (1cm, 2.5cm, 1fr),
    align:   (left + horizon, left + horizon, left + horizon),
    stroke:  zebra_stroke,
    fill:    zebra_fill,
    inset:   (x: 4pt, y: 4pt),

    [*Afk.*], [*Categorie*], [*Beschrijving*],

    ..cats.map(c => {
      let (afk, naam, tekst) = c
      let beschrijving = if tekst == "" {
        [—]
      } else {
        eval(_guard_markup(tekst), mode: "markup", scope: _eval_scope)
      }
      (text(9pt)[#afk], [#naam], beschrijving)
    }).flatten()
  )
}

// ── Grade histogram ────────────────────────────────────────────────────────────
// Shows a 12-bin histogram of all student grades for the exam, below the
// charts per level on page 2. Skipped entirely when fewer than 10 grades are available.
// The bin containing the current student's grade is highlighted in blue
// crosshatch (only when grade ≥ 5,5). A congratulatory ranking message is
// appended for the students the core ranks (decision 16). `visible: false` (the Rapport
// modal's "Cijferhistogram weergeven" off, decisions 166, 178) leaves out the histogram but
// keeps the ranking line.

#let ranking_line(ranking, niveau: none) = {
  // Who gets which line is decided in the core (decision 16).
  let op = if niveau == none { "" } else { " op " + niveau + "niveau" }
  if ranking == "top10" {
    v(4pt)
    text(9pt)[Gefeliciteerd! Je resultaat#op hoort bij de beste 10% van de toetsresultaten! \u{1F451}]
  } else if ranking == "top20" {
    v(4pt)
    text(9pt)[Gefeliciteerd! Je resultaat#op hoort bij de beste 20% van de toetsresultaten! \u{1F948}]
  }
}

#let _bins_canvas(bins, student_bin, current_grade_num, breedte: 17.0) = {
  let smal = breedte < 17.0
  let bin_labels = ("<4,5", "<5,0", "<5,5", "<6,0", "<6,5", "<7,0",
                    "<7,5", "<8,0", "<8,5", "<9,0", "<9,5", "≤10")

  // ── Y-axis scaling ──────────────────────────────────────────────────────────
  let max_count = bins.fold(0, (a, b) => calc.max(a, b))
  let y_max = calc.max(1, max_count)
  let tick_step = if y_max <= 5 { 1 }
    else if y_max <= 10 { 2 }
    else if y_max <= 20 { 5 }
    else { 10 }

  // ── Canvas layout constants ─────────────────────────────────────────────────
  let cv_w = breedte
  let cv_h = 6.0
  let lm   = if smal { 0.7 } else { 1.0 }   // left margin (y-axis labels)
  let bm   = 1.0   // bottom margin (space for 9pt rotated x-labels)
  let tm   = 0.4   // top margin
  let rm   = 0.2   // right margin
  let plot_w = cv_w - lm - rm
  let plot_h = cv_h - bm - tm
  let slot_w = plot_w / 12.0
  let bar_w  = if smal { 0.48 } else { 1.0 }
  let bar_offset = (slot_w - bar_w) / 2.0

  canvas(length: 1cm, {
    import draw: rect, line, content

    // Invisible bounding box
    rect((0, 0), (cv_w, cv_h), stroke: none, fill: none)

    // Y-axis gridlines and labels
    let tick = tick_step
    while tick <= y_max {
      let y = float(tick) / float(y_max) * plot_h + bm
      line(
        (lm, y), (lm + plot_w, y),
        stroke: (paint: gray.lighten(50%), thickness: 0.4pt, dash: "dashed"),
      )
      content((lm - 0.08, y), text(9pt, fill: gray.darken(10%))[#tick], anchor: "east")
      tick = tick + tick_step
    }

    // Baseline
    line(
      (lm, bm), (lm + plot_w, bm),
      stroke: (paint: gray.lighten(10%), thickness: 0.6pt),
    )

    // Vertical dividers between bins
    for i in range(0, 13) {
      let x = lm + float(i) * slot_w
      line(
        (x, bm), (x, bm + plot_h),
        stroke: (paint: gray.lighten(40%), thickness: 0.4pt),
      )
    }

    // Bars
    for (i, count) in bins.enumerate() {
      let x0 = lm + float(i) * slot_w + bar_offset
      let x1 = x0 + bar_w
      let cx = (x0 + x1) / 2.0
      let bar_h = if y_max > 0 { float(count) / float(y_max) * plot_h } else { 0.0 }

      let highlight = student_bin != none and i == student_bin and current_grade_num != none and current_grade_num >= 5.5
      let fill = if highlight { FILL_HIST_HIGHLIGHT } else { gray.darken(20%) }

      if count > 0 {
        rect((x0, bm), (x1, bm + bar_h), fill: fill, stroke: none)
        content(
          (cx, bm + bar_h + 0.12),
          text(7pt)[#count],
          anchor: "south",
        )
      }

      // X-axis label, rotated −45°
      // anchor "east" = lower-right tip of the rotated text; placing it well
      // below the baseline ensures the text body clears the plot area.
      content(
        (cx + 0.2, bm - 0.75),
        text(if smal { 8pt } else { 9pt })[#bin_labels.at(i)],
        angle: -45deg,
        anchor: "east",
      )
    }
  })
}

// The name of a level of a toets with two marks: "havoniveau".
#let _op(niveau) = "Op " + niveau + "niveau"

// `cijfers`: the student's marks, `bins` per mark (M6 decision 83): two histograms side by side, one
// wide one for a single mark. The order of the students is nearly always the same for both marks, so
// the ranking line stands there once; where they differ, or only one has a histogram, a line per level.
#let grade_histogram(cijfers, visible: true) = {
  let met = cijfers.filter(c => c.bins != none)
  if met.len() == 0 { return }
  if visible {
    section_label[Verdeling toetscijfers]
    v(4pt)
    if cijfers.len() == 1 {
      _bins_canvas(met.first().bins, met.first().grade_bin, met.first().grade_num)
    } else {
      grid(
        columns: (1fr, 1fr),
        column-gutter: 0.5cm,
        ..met.map(c => align(center)[
          #text(9pt, weight: "bold", _op(c.niveau))
          #v(0pt)
          #_bins_canvas(c.bins, c.grade_bin, c.grade_num, breedte: 8.2)
        ]),
      )
    }
  }
  if met.len() == cijfers.len() and met.map(c => c.ranking).dedup().len() == 1 { ranking_line(met.first().ranking) } else {
    for c in met { ranking_line(c.ranking, niveau: c.niveau) }
  }
}

// ── The sentence about the cijfer ──────────────────────────────────────────────

// "elke 4 punten", "elk punt".
#let _elke(punten) = if punten == 1 { "elk punt" } else { "elke " + _num(punten) + " punten" }
#let _hoofdletter(s) = upper(s.first()) + s.slice(1)

// One mark (board 167). `norm`: the cijferbepaling, none for the N-term with one mark.
#let _een_cijfer(c, norm, n_term) = {
  let cijfer = [Je cijfer is een *#c.grade*.]
  if norm == none { return [De N-term is N=#_num(n_term). #cijfer] }
  let punten = norm.at("punten", default: none)
  if norm.methode == "nterm" { [De N-term is N=#_num1(norm.n_term). #cijfer] }
  else if norm.methode == "cesuur" {
    [Voor een #_num1(norm.cijfer) had je #_num(norm.percentage)% van de punten nodig. #cijfer]
  } else if norm.methode == "goed" {
    [#_hoofdletter(_elke(punten)) #if punten == 1 [is] else [zijn] één cijferpunt waard. #cijfer]
  } else if norm.methode == "fout" {
    if punten == 1 [Elk punt dat je miste, kost één cijferpunt. #cijfer]
    else [#_hoofdletter(_elke(punten)) die je miste, kosten één cijferpunt. #cijfer]
  } else { cijfer }
}

// The cijferbepaling of one of two marks; a damaged one is not in `norms`, or `onbekend`.
#let _norm_van(norms, niveau) = norms.at(niveau, default: (methode: "onbekend"))

// Two marks: what each came to, then the cijferbepaling of both, the lower level first.
#let _twee_cijfers(cijfers, norms) = {
  let (laag, hoog) = cijfers
  let (a, b) = (_norm_van(norms, laag.niveau), _norm_van(norms, hoog.niveau))
  let n(norm) = if norm.methode == "nterm" [ (N=#_num1(norm.n_term))]
  [#_op(laag.niveau) is je cijfer een *#laag.grade*#n(a), op #(hoog.niveau)niveau een *#hoog.grade*#n(b).]
  // One of them damaged (M6 decision 75): no sentence about the cijferbepaling.
  if a.methode != b.methode { return }
  if a.methode == "cesuur" {
    [ Voor een #_num1(a.cijfer) had je op #(laag.niveau)niveau #_num(a.percentage)% van de punten nodig en ]
    if a.cijfer != b.cijfer [voor een #_num1(b.cijfer) ]
    [op #(hoog.niveau)niveau #_num(b.percentage)%.]
  } else if a.methode == "goed" {
    [ #_op(laag.niveau) #if a.punten == 1 [is] else [zijn] #_elke(a.punten) één cijferpunt waard, op #(hoog.niveau)niveau #_elke(b.punten).]
  } else if a.methode == "fout" {
    [ #_op(laag.niveau) #if a.punten == 1 [kost] else [kosten] #_elke(a.punten) #if a.punten == 1 [dat] else [die] je miste één cijferpunt, op #(hoog.niveau)niveau #_elke(b.punten).]
  }
}

// The cijfers of a student without scores (an overwritten cijfer, decision 6).
#let _alleen_cijfers(cijfers) = {
  let met = cijfers.filter(c => c.grade_num != none)
  if cijfers.len() == 1 or met.len() == 0 [Je cijfer is een *#cijfers.first().grade*.]
  else if met.len() == 1 [#_op(met.first().niveau) is je cijfer een *#met.first().grade*.]
  else [#_op(met.at(0).niveau) is je cijfer een *#met.at(0).grade*, op #(met.at(1).niveau)niveau een *#met.at(1).grade*.]
}

#let _overschreven(cijfers) = {
  let met = cijfers.filter(c => c.grade_overridden)
  if met.len() == 0 { }
  else if cijfers.len() == 1 [Dit cijfer is met de hand overschreven door de docent.]
  else if met.len() == 2 [Deze cijfers zijn met de hand overschreven door de docent.]
  else [Het cijfer op #(met.first().niveau)niveau is met de hand overschreven door de docent.]
}

// ── Render ─────────────────────────────────────────────────────────────────────
#let render(exam_info, student_data) = {
  let n = student_data.len()
  // B-07: one dot size for the whole exam, the larger one as soon as any score or maximum
  // has a fraction.
  let half = _has_fraction(exam_info.global_max_points) or student_data.any(s =>
    s.vragen.any(q => _has_fraction(q.score) or _has_fraction(q.max)))
  let dots = _dots(half)
  let niveaus = _niveaus(exam_info)
  // Without levels: no column, uitleg and charts of them.
  let total = exam_info.at("total", default: false) or niveaus.len() == 0
  let taxonomie = exam_info.at("taxonomie", default: none)
  let rtti = taxonomie == none
  let norms = exam_info.at("norms", default: (:))
  let onderwerpen = student_data.map(s => s.at("onderwerpen", default: none))
  let ow_dots = _dots(onderwerpen.any(o => o != none and o.rijen.any(r =>
    _has_fraction(r.score) or _has_fraction(r.max))))
  for (i, student) in student_data.enumerate() {
    let vragen = student.vragen.map(_guard_vraag)
    // One mark, or of a toets with two marks those that the student gets.
    let cijfers = if "cijfers" in student {
      let bins = exam_info.at("grade_bins_per", default: (:))
      student.cijfers.map(c => c + (bins: bins.at(c.niveau, default: none)))
    } else {
      ((
        grade: student.grade,
        grade_num: student.grade_num,
        grade_overridden: student.at("grade_overridden", default: false),
        grade_bin: student.at("grade_bin", default: none),
        ranking: student.at("ranking", default: none),
        bins: exam_info.at("grade_bins", default: none),
      ),)
    }
    student_start(i, exam_info.subject_display + " " + exam_info.name + " \u{2014} " + student.name)
    [= Toetsanalyse #exam_info.subject_display #exam_info.name
    == #student.group — #student.name (#student.student_nr)

    #v(8pt)

    #if student.at("grade_only", default: false) { _alleen_cijfers(cijfers) } else [Je hebt #_num(student.score) / #_num(student.max_score) punten behaald#if student.max_score > 0 [ en had dus #int(student.score_pct)% goed]. #if cijfers.len() == 2 { _twee_cijfers(cijfers, norms) } else {
      let norm = if "niveau" in cijfers.first() { _norm_van(norms, cijfers.first().niveau) } else { exam_info.at("norm", default: none) }
      _een_cijfer(cijfers.first(), norm, exam_info.n_term)
    }]
    #_overschreven(cijfers)

    #v(4pt)
    ]
    if not student.at("grade_only", default: false) {
      lollipop_chart(vragen, exam_info.global_max_points, dots, niveau: if total { none } else if rtti { "RTTI" } else { taxonomie })
      v(10pt)
      if onderwerpen.at(i) != none {
        onderwerpen_section(onderwerpen.at(i), ow_dots)
        v(10pt)
      }
    }
    obs_section(student.observaties)
    v(10pt)
    // A total exam has advice only from observaties: no empty table without them.
    if not total or student.leeradvies_rows.len() > 0 {
      leeradvies_section(student.leeradvies_rows)
    }
    if not total and not student.at("grade_only", default: false) {
      pagebreak()
      let key = if rtti { "uitleg_rtti" } else { "uitleg" }
      niveau_uitleg_section(niveaus, student.at(key, default: exam_info.at(key)),
        if rtti [Uitleg RTTI-categorieën] else [Uitleg van de niveaus (#taxonomie)])
      v(18pt)
      let points = if rtti { student.rtti_points } else { student.niveau_points }
      let totals = niveau_summary(niveaus, points)
      grid(
        columns: (1fr, 1fr),
        column-gutter: 0.5cm,
        niveau_pie(totals, points, if rtti { "RTTI" } else { taxonomie }),
        niveau_bar(totals, points, if rtti [Jouw RTTI-scores] else [Jouw scores per niveau]),
      )
    }
    v(10pt)
    grade_histogram(cijfers, visible: exam_info.at("show_histogram", default: true))
    student_end(i, n)
  }
}
