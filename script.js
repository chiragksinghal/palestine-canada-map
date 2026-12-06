// ---------- 1. Basic settings ----------
const width = 960;
const height = 400;          // map height (the slider sits below it)
const svg = d3.select("#map");

const origin = [34.45, 31.50];   // Gaza [longitude, latitude]

// ---------- 2. Matching QGIS: lon/lat → pixels ----------
// MUST match QGIS → map item → Item Properties → Extents
const extent = { xmin: -145, xmax: 47, ymin: 4, ymax: 84 };

const x = d3.scaleLinear().domain([extent.xmin, extent.xmax]).range([0, width]);
const y = d3.scaleLinear().domain([extent.ymin, extent.ymax]).range([height, 0]);
const project = ([lon, lat]) => [x(lon), y(lat)];

// ---------- 3. The QGIS map as background ----------
svg.append("image")
  .attr("href", "basemap.png")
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
const DOT_RADIUS = 2;
const DOT_COLOUR = "#c0392b";
const SEAT_MAX_LAT = 60;     // dots land south of this latitude (90 = all of Canada)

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

// ---------- 6. Load Canada's outline, then build everything ----------
d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json")
  .then(world => {
    const countries = topojson.feature(world, world.objects.countries);
    const canada = countries.features.find(f => f.id === "124");   // 124 = Canada
    build(canada);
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

function build(canada) {
  const bounds = d3.geoBounds(canada);
  const maxDots = d3.max(data, d => d.students);   // one dot per student

  // Each dot: start near Gaza, bend through the shared control points, end at its seat
  const dots = d3.range(maxDots).map(() => {
    const seat = project(randomPointIn(canada, bounds));
    return {
      p0: [START[0] + jitter(6), START[1] + jitter(6)],
      p1: [CONTROL_1[0] + jitter(14), CONTROL_1[1] + jitter(14)],
      p2: [CONTROL_2[0] + jitter(20), CONTROL_2[1] + jitter(20)],
      p3: seat,
      inCanada: false
    };
  });

  const dotCircles = svg.append("g")
    .selectAll("circle")
    .data(dots)
    .join("circle")
      .attr("r", DOT_RADIUS)
      .attr("fill", DOT_COLOUR)
      .attr("stroke", DOT_COLOUR)
      .attr("stroke-width", 0.8)
      .attr("opacity", 0);

  // ---------- 7. The slider ----------
  const sliderY = 425;

  const sliderScale = d3.scaleLinear()
    .domain([firstYear, lastYear])
    .range([60, width - 60])
    .clamp(true);

  const slider = svg.append("g");

  slider.append("g")
    .attr("transform", `translate(0, ${sliderY})`)
    .call(d3.axisBottom(sliderScale)
      .tickValues(data.map(d => d.year))          // label every stop
      .tickFormat(yr => {
        const row = data.find(d => d.year === yr);
        return row.label || yr;
      }));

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
    .attr("font-size", 10).attr("fill", "#555")
    .attr("opacity", 0)
    .text("Valid study permits held by Palestinian passport holders on May 31, 2026.");

  // ---------- 8. showRow(): make the map match one data point ----------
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
          circle.attr("cx", d.p3[0]).attr("cy", d.p3[1]).attr("opacity", 0.85);
          return;
        }

        circle.attr("cx", d.p0[0]).attr("cy", d.p0[1]).attr("opacity", 0)
          .transition()
            .delay(launched++ * gap)
            .duration(FLIGHT_MS)
            .ease(d3.easeSinInOut)
            .on("start", () => circle.attr("opacity", 0.9))
            .tween("fly", () => t => {
              const [px, py] = bezier(d, t);
              circle.attr("cx", px).attr("cy", py);
            })
            .attr("opacity", 0.85);

      } else if (!wanted && d.inCanada) {
        // NOT NEEDED: fade out where it is
        d.inCanada = false;
        circle.interrupt()
          .transition()
            .duration(instant ? 0 : FADE_MS)
            .attr("opacity", 0);
      }
    });

    // Show the note only at the May 2026 stop
    caveat.attr("opacity", row.special ? 1 : 0);
  }

  // ---------- 9. Dragging ----------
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

  // ---------- 10. Start ----------
  showRow(data[0], true);
  reportHeight();
}

// ---------- Tell the article page how tall this graphic is ----------
function reportHeight() {
  parent.postMessage({ gazetteHeight: document.body.offsetHeight }, "*");
}
window.addEventListener("load", reportHeight);
window.addEventListener("resize", reportHeight);