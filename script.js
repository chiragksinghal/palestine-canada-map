// ---------- 1. Basic settings ----------
const width = 960;
const height = 400;          // map height (counter and slider sit below it)
const svg = d3.select("#map");
const tooltip = d3.select("#tooltip");

const origin = [34.45, 31.50];   // Gaza [longitude, latitude]: where dots take off

// ---------- 2. Matching QGIS: lon/lat → pixels ----------
// MUST match QGIS → map item → Item Properties → Extents
const extent = { xmin: -145, xmax: 47, ymin: 4, ymax: 84 };

const x = d3.scaleLinear().domain([extent.xmin, extent.xmax]).range([0, width]);
const y = d3.scaleLinear().domain([extent.ymin, extent.ymax]).range([height, 0]);
const project = ([lon, lat]) => [x(lon), y(lat)];

// The same lon/lat → pixel rule, in the form d3.geoPath needs to draw shapes
const flatProjection = d3.geoTransform({
  point(lon, lat) { this.stream.point(x(lon), y(lat)); }
});
const flatPath = d3.geoPath(flatProjection);

// ---------- 3. The QGIS map as background ----------
// Bump ?v= every time you replace basemap.png
svg.append("image")
  .attr("href", "basemap.png?v=3")
  .attr("width", width)
  .attr("height", height);

// ---------- 4. DATA ----------
// 2000–2024: IRCC open data, study permit holders on Dec. 31,
//   country of citizenship "Palestinian Authority (Gaza/West Bank)". Rounded to nearest 5.
// May 2026: IRCC news notice, valid study permits held by Palestinian
//   passport holders as of May 31, 2026. NOT a Dec. 31 figure.
const data = [
  { year: 2000, students: 50 },
  { year: 2001, students: 70 },
  { year: 2002, students: 65 },
  { year: 2003, students: 85 },
  { year: 2004, students: 70 },
  { year: 2005, students: 50 },
  { year: 2006, students: 65 },
  { year: 2007, students: 70 },
  { year: 2008, students: 90 },
  { year: 2009, students: 110 },
  { year: 2010, students: 110 },
  { year: 2011, students: 120 },
  { year: 2012, students: 135 },
  { year: 2013, students: 145 },
  { year: 2014, students: 130 },
  { year: 2015, students: 135 },
  { year: 2016, students: 170 },
  { year: 2017, students: 190 },
  { year: 2018, students: 225 },
  { year: 2019, students: 265 },
  { year: 2020, students: 240 },
  { year: 2021, students: 270 },
  { year: 2022, students: 300 },
  { year: 2023, students: 310 },
  { year: 2024, students: 315 },
  // 2026.42 ≈ May 31, 2026, so it sits at its true place in time
  { year: 2026.42, students: 236, label: "May 2026", special: true }
];
const firstYear = data[0].year;
const lastYear = data[data.length - 1].year;

// ---------- 5. Settings ----------
const FLIGHT_MS = 2500;      // one flight takes 2.5 seconds
const FADE_MS = 600;         // fading out takes 0.6 seconds
const STAGGER_MS = 60;       // normal gap between take-offs…
const MAX_SPREAD_MS = 2000;  // …but a whole wave never takes longer than 2 s to depart
const COUNTER_MS = 1500;     // how long the counter takes to count to the new number
const DOT_RADIUS = 2;
const DOT_COLOUR = "#B3261E";      // deep red, matches Palestine on the basemap
const DOT_OUTLINE = "#FFFFFF";     // thin white ring keeps dots distinct
const TEXT_COLOUR = "#222222";
const NOTE_COLOUR = "#4A4A4A";
const SEAT_MAX_LAT = 90;     // dots land south of this latitude (90 = all of Canada, 72 = no high Arctic)
const CANDIDATES = 15;       // spots tried per dot; higher = more even spacing

// The shared "magnets" every route bends toward, so the dots travel as one stream
const CONTROL_1 = project([5, 60]);     // over the North Atlantic, near Europe
const CONTROL_2 = project([-50, 58]);   // off Labrador, just before Canada
const START = project(origin);

const rand = d3.randomLcg(42);   // seeded random: same "random" layout for every reader
const jitter = amount => (rand() - 0.5) * amount;

// A cubic Bézier curve: where is the dot at fraction t (0 → 1) of its trip?
function bezier(d, t) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
  return [
    a * d.p0[0] + b * d.p1[0] + c * d.p2[0] + e * d.p3[0],
    a * d.p0[1] + b * d.p1[1] + c * d.p2[1] + e * d.p3[1]
  ];
}

// ---------- 6. Load the country outlines, then build everything ----------
d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json")
  .then(world => {
    const countries = topojson.feature(world, world.objects.countries).features;
    const canada = countries.find(f => f.id === "124");   // 124 = Canada
    const palestine = countries.find(f => f.id === "275" ||
      (f.properties && f.properties.name === "Palestine"));   // 275 = Palestine
    build(canada, palestine);
  });

// Pick a random point inside Canada (below SEAT_MAX_LAT)
function randomPointIn(shape, bounds) {
  const [[minLon, minLat], [maxLon, maxLat]] = bounds;
  const top = Math.min(maxLat, SEAT_MAX_LAT);
  while (true) {
    const p = [minLon + rand() * (maxLon - minLon), minLat + rand() * (top - minLat)];
    if (d3.geoContains(shape, p)) return p;
  }
}

// Best-candidate sampling: for each new seat, try several random spots and keep
// the one farthest from every seat already placed → an even, natural-looking spread
function evenSeats(shape, bounds, count) {
  const seats = [];
  for (let n = 0; n < count; n++) {
    let best = null;
    let bestDist = -1;
    for (let k = 0; k < CANDIDATES; k++) {
      const candidate = project(randomPointIn(shape, bounds));
      let nearest = Infinity;
      for (const s of seats) {
        const d = (s[0] - candidate[0]) ** 2 + (s[1] - candidate[1]) ** 2;
        if (d < nearest) nearest = d;
      }
      if (nearest > bestDist) {
        bestDist = nearest;
        best = candidate;
      }
    }
    seats.push(best);
  }
  return seats;
}

function build(canada, palestine) {
  const bounds = d3.geoBounds(canada);
  const maxDots = d3.max(data, d => d.students);   // one dot per student
  const seats = evenSeats(canada, bounds, maxDots);

  // ---------- 7. Hover areas: invisible copies of each outline that catch the mouse ----------
  let hovering = null;       // "canada", "palestine" or null
  let lastPointer = null;

  const canadaHover = svg.append("path")
    .datum(canada)
    .attr("d", flatPath)
    .attr("fill", "transparent")     // invisible, but still catches the mouse
    .attr("stroke", "none")
    .attr("stroke-linejoin", "round");

  const palestineHover = svg.append("path")
    .datum(palestine)
    .attr("d", palestine ? flatPath : null)   // skip quietly if the outline is missing
    .attr("fill", "transparent")
    .attr("stroke", "none")
    .attr("stroke-linejoin", "round");

  // Put the box next to the pointer, flipping sides near the edges
  function placeTooltip(pointer) {
    const box = tooltip.node().getBoundingClientRect();
    let left = pointer.clientX + 14;
    let top = pointer.clientY + 14;
    if (left + box.width > window.innerWidth - 4) left = pointer.clientX - box.width - 14;
    if (top + box.height > window.innerHeight - 4) top = pointer.clientY - box.height - 14;
    tooltip.style("left", left + "px").style("top", top + "px");
  }

  function showCanadaTooltip(pointer) {
    if (!shownRow) return;
    hovering = "canada";
    lastPointer = { clientX: pointer.clientX, clientY: pointer.clientY };

    canadaHover.attr("stroke", TEXT_COLOUR).attr("stroke-width", 0.8);
    palestineHover.attr("stroke", "none");

    tooltip
      .html(`<div class="tt-country">Canada</div>
             <div><span class="tt-number">${shownRow.students.toLocaleString()}</span> Palestinian students</div>
             <div class="tt-year">${shownRow.label || shownRow.year}</div>`)
      .style("opacity", 1);
    placeTooltip(lastPointer);
  }

  function showPalestineTooltip(pointer) {
    hovering = "palestine";
    lastPointer = { clientX: pointer.clientX, clientY: pointer.clientY };

    palestineHover.attr("stroke", TEXT_COLOUR).attr("stroke-width", 0.8);
    canadaHover.attr("stroke", "none");

    tooltip
      .html(`<div class="tt-country">Palestinian Authority (Gaza/West Bank)</div>`)
      .style("opacity", 1);
    placeTooltip(lastPointer);
  }

  function hideTooltip() {
    hovering = null;
    canadaHover.attr("stroke", "none");
    palestineHover.attr("stroke", "none");
    tooltip.style("opacity", 0);
  }

  canadaHover
    .on("pointerenter pointermove", showCanadaTooltip)
    .on("pointerleave", event => {
      if (event.pointerType !== "touch") hideTooltip();   // on phones, keep it until the next tap
    });

  palestineHover
    .on("pointerenter pointermove", showPalestineTooltip)
    .on("pointerleave", event => {
      if (event.pointerType !== "touch") hideTooltip();
    });

  // Phones: tapping anywhere that isn't Canada or Palestine hides the box
  svg.on("pointerdown", event => {
    if (event.target !== canadaHover.node() && event.target !== palestineHover.node()) {
      hideTooltip();
    }
  });

  // ---------- 8. The dots ----------
  // Each dot: start near Gaza, bend through the shared control points, end at its seat
  const dots = seats.map(seat => ({
    p0: [START[0] + jitter(6), START[1] + jitter(6)],
    p1: [CONTROL_1[0] + jitter(14), CONTROL_1[1] + jitter(14)],
    p2: [CONTROL_2[0] + jitter(20), CONTROL_2[1] + jitter(20)],
    p3: seat,
    inCanada: false
  }));

  const dotCircles = svg.append("g")
    .attr("pointer-events", "none")   // dots never block the hover areas
    .selectAll("circle")
    .data(dots)
    .join("circle")
      .attr("r", DOT_RADIUS)
      .attr("fill", DOT_COLOUR)
      .attr("stroke", DOT_OUTLINE)
      .attr("stroke-width", 0.6)
      .attr("opacity", 0);

  // ---------- 9. The counter (between the map and the slider) ----------
  const counter = svg.append("text")
    .attr("x", 60)                 // lines up with the start of the slider
    .attr("y", height + 24)        // just below the map
    .attr("font-size", 13)
    .attr("fill", TEXT_COLOUR);

  const counterLabel = counter.append("tspan");
  const counterNumber = counter.append("tspan").attr("font-weight", "bold");

  // ---------- 10. The slider ----------
  const sliderY = 455;

  const sliderScale = d3.scaleLinear()
    .domain([firstYear, lastYear])
    .range([60, width - 60])
    .clamp(true);

  const slider = svg.append("g");

  const axis = slider.append("g")
    .attr("transform", `translate(0, ${sliderY})`)
    .call(d3.axisBottom(sliderScale)
      .tickValues(data.map(d => d.year))          // label every stop
      .tickFormat(yr => {
        const row = data.find(d => d.year === yr);
        return row.label || yr;
      }));

  // Slider line, ticks and labels: same colour and font as the rest
  axis.attr("font-family", null);                 // use DM Sans, not D3's default font
  axis.selectAll("path, line").attr("stroke", TEXT_COLOUR);
  axis.selectAll("text").attr("fill", TEXT_COLOUR);

  const handle = slider.append("circle")
    .attr("cx", sliderScale(firstYear))
    .attr("cy", sliderY)
    .attr("r", 9)
    .attr("fill", DOT_COLOUR)
    .attr("stroke", "#fff")
    .attr("stroke-width", 2);

  // Note: only visible at the May 2026 stop, below the slider labels
  const caveat = svg.append("text")
    .attr("x", width - 60).attr("y", sliderY + 42)
    .attr("text-anchor", "end")
    .attr("font-size", 10).attr("fill", NOTE_COLOUR)
    .attr("opacity", 0)
    .text("Valid study permits held by Palestinian passport holders on May 31, 2026.");

  // ---------- 11. showRow(): make the map match one data point ----------
  let shownRow = null;

  function showRow(row, instant = false) {
    if (row === shownRow) return;
    shownRow = row;

    const target = row.students;

    // How many dots are about to take off? Used to space them evenly
    const toLaunch = dots.filter((d, i) => i < target && !d.inCanada).length;
    const gap = toLaunch > 0 ? Math.min(STAGGER_MS, MAX_SPREAD_MS / toLaunch) : 0;
    let launched = 0;

    dotCircles.each(function (d, i) {
      const circle = d3.select(this);
      const wanted = i < target;

      if (wanted && !d.inCanada) {
        // NEEDED: fly from Gaza to its seat
        d.inCanada = true;
        circle.interrupt();

        if (instant) {
          circle.attr("cx", d.p3[0]).attr("cy", d.p3[1]).attr("opacity", 0.9);
          return;
        }

        circle.attr("cx", d.p0[0]).attr("cy", d.p0[1]).attr("opacity", 0)
          .transition()
            .delay(launched++ * gap)
            .duration(FLIGHT_MS)
            .ease(d3.easeSinInOut)
            .on("start", () => circle.attr("opacity", 0.95))
            .tween("fly", () => t => {
              const [px, py] = bezier(d, t);
              circle.attr("cx", px).attr("cy", py);
            })
            .attr("opacity", 0.9);

      } else if (!wanted && d.inCanada) {
        // NOT NEEDED: fade out where it is
        d.inCanada = false;
        circle.interrupt()
          .transition()
            .duration(instant ? 0 : FADE_MS)
            .attr("opacity", 0);
      }
    });

    // ----- The counter -----
    counterLabel.text(`Number of Palestinian students in Canada in ${row.label || row.year}: `);

    if (instant) {
      counterNumber.text(target);
    } else {
      const from = +counterNumber.text() || 0;   // whatever number is showing right now
      counterNumber.interrupt()
        .transition()
          .duration(COUNTER_MS)
          .ease(d3.easeCubicOut)
          .textTween(() => {
            const count = d3.interpolateRound(from, target);
            return t => String(count(t));
          });
    }

    // Show the note only at the May 2026 stop
    caveat.attr("opacity", row.special ? 1 : 0);

    // If the Canada box is open, update it to the new year
    if (hovering === "canada" && lastPointer) showCanadaTooltip(lastPointer);
  }

  // ---------- 12. Dragging ----------
  slider.append("rect")
    .attr("x", 40).attr("width", width - 80)
    .attr("y", sliderY - 25).attr("height", 50)
    .attr("fill", "transparent")
    .attr("cursor", "pointer")
    .call(d3.drag()
      .on("start drag", event => {
        const value = sliderScale.invert(event.x);
        handle.attr("cx", sliderScale(value));
        showRow(d3.least(data, d => Math.abs(d.year - value)));
      })
      .on("end", () => {
        handle.transition().duration(200)
          .attr("cx", sliderScale(shownRow.year));
      }));

  // ---------- 13. Start ----------
  showRow(data[0], true);
  reportHeight();
}

// ---------- Tell the article page how tall this graphic is ----------
function reportHeight() {
  parent.postMessage({ gazetteHeight: document.body.offsetHeight }, "*");
}
window.addEventListener("load", reportHeight);
window.addEventListener("resize", reportHeight);