// ---------- 1. Basic settings ----------
const width = 960;
const height = 400;          // map height (the slider sits below it)
const svg = d3.select("#map");

// [longitude, latitude], longitude FIRST
const origin = [34.45, 31.50];          // Gaza
const destination = [-79.38, 43.65];    // Toronto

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

// ---------- 4. The curved route ----------
const routeInterp = d3.geoInterpolate(origin, destination);
const routePoints = d3.range(0, 1.01, 0.01).map(t => project(routeInterp(t)));

svg.append("path")
  .attr("class", "route")
  .attr("d", d3.line()(routePoints));

// ---------- 5. Endpoint markers ----------
const [ox, oy] = project(origin);
const [dx, dy] = project(destination);
svg.append("circle").attr("cx", ox).attr("cy", oy).attr("r", 5).attr("fill", "#c0392b");
svg.append("circle").attr("cx", dx).attr("cy", dy).attr("r", 5).attr("fill", "#2c3e50");

// ---------- 6. DATA: PLACEHOLDER NUMBERS, NOT REAL ----------
// Palestinian students in Canada at the end of each year
const data = [
  { year: 2015, students: 40 },
  { year: 2016, students: 55 },
  { year: 2017, students: 60 },
  { year: 2018, students: 75 },
  { year: 2019, students: 90 },
  { year: 2020, students: 70 },
  { year: 2021, students: 65 },
  { year: 2022, students: 85 },
  { year: 2023, students: 110 },
  { year: 2024, students: 150 },
  { year: 2025, students: 130 }
];
const firstYear = data[0].year;
const lastYear = data[data.length - 1].year;

// ---------- 7. Build the dots ----------
const PEOPLE_PER_DOT = 5;    // one dot = 5 students
const FLIGHT_MS = 1500;      // one flight takes 1.5 seconds
const FADE_MS = 600;         // fading out takes 0.6 seconds
const STAGGER_MS = 30;       // gap between take-offs

const jitter = amount => (Math.random() - 0.5) * amount;
const dotsForYear = year => Math.round(data.find(d => d.year === year).students / PEOPLE_PER_DOT);
const maxDots = d3.max(data, d => Math.round(d.students / PEOPLE_PER_DOT));

// One object per dot we could ever need, each with a fixed seat near Toronto
const dots = d3.range(maxDots).map(i => {
  const angle = i * 137.5 * Math.PI / 180;   // golden angle, in radians
  const radius = 3.2 * Math.sqrt(i);
  const start = [origin[0] + jitter(1.5), origin[1] + jitter(1.5)];
  return {
    homeX: dx + radius * Math.cos(angle),
    homeY: dy + radius * Math.sin(angle),
    start: start,
    path: d3.geoInterpolate(start, destination),
    inCanada: false
  };
});

const dotCircles = svg.append("g")
  .selectAll("circle")
  .data(dots)
  .join("circle")
    .attr("r", 2.5)
    .attr("fill", "#c0392b")
    .attr("opacity", 0);

// ---------- 8. Counter and legend ----------
const yearText = svg.append("text")
  .attr("x", 30).attr("y", 55)
  .attr("font-size", 40).attr("font-weight", "bold").attr("fill", "#333");

const countText = svg.append("text")
  .attr("x", 30).attr("y", 82)
  .attr("font-size", 16).attr("fill", "#333");

const changeText = svg.append("text")
  .attr("x", 30).attr("y", 104)
  .attr("font-size", 14).attr("fill", "#555");

svg.append("text")
  .attr("x", 30).attr("y", 126)
  .attr("font-size", 13).attr("fill", "#555")
  .text(`● = ${PEOPLE_PER_DOT} students`);

// ---------- 9. showYear(): make the map match a year ----------
let shownYear = null;

function showYear(year, instant = false) {
  if (year === shownYear) return;        // nothing to do
  shownYear = year;

  const target = dotsForYear(year);
  let launched = 0;

  dotCircles.each(function (d, i) {
    const circle = d3.select(this);
    const wanted = i < target;           // dots 0 … target-1 should be in Canada

    if (wanted && !d.inCanada) {
      // NEEDED: fly from Gaza to its seat
      d.inCanada = true;
      circle.interrupt();

      if (instant) {                     // first load: just place it
        circle.attr("cx", d.homeX).attr("cy", d.homeY).attr("opacity", 0.85);
        return;
      }

      const [sx, sy] = project(d.start);
      circle.attr("cx", sx).attr("cy", sy).attr("opacity", 0)
        .transition()
          .delay(launched++ * STAGGER_MS)
          .duration(FLIGHT_MS)
          .ease(d3.easeCubicInOut)
          .on("start", () => circle.attr("opacity", 0.9))
          .tween("fly", () => t => {
            const [px, py] = project(d.path(t));
            circle.attr("cx", px + (d.homeX - dx) * t)
                  .attr("cy", py + (d.homeY - dy) * t);
          })
          .attr("opacity", 0.85);

    } else if (!wanted && d.inCanada) {
      // NOT NEEDED: fade out wherever it is
      d.inCanada = false;
      circle.interrupt()
        .transition()
          .duration(instant ? 0 : FADE_MS)
          .attr("opacity", 0);
    }
  });

  // Update the text
  const row = data.find(d => d.year === year);
  const prev = data.find(d => d.year === year - 1);

  yearText.text(year);
  countText.text(`${row.students.toLocaleString()} Palestinian students in Canada`);

  if (prev) {
    const change = row.students - prev.students;
    changeText.text(`${change >= 0 ? "▲" : "▼"} ${Math.abs(change)} from ${year - 1}`);
  } else {
    changeText.text("");
  }
}

// ---------- 10. The slider: steps between whole years ----------
const sliderY = 425;

const sliderScale = d3.scaleLinear()
  .domain([firstYear, lastYear])
  .range([60, width - 60])
  .clamp(true);

const slider = svg.append("g");

slider.append("g")
  .attr("transform", `translate(0, ${sliderY})`)
  .call(d3.axisBottom(sliderScale)
    .tickValues(data.map(d => d.year))
    .tickFormat(d3.format("d")));

const handle = slider.append("circle")
  .attr("cx", sliderScale(firstYear))
  .attr("cy", sliderY)
  .attr("r", 9)
  .attr("fill", "#c0392b")
  .attr("stroke", "#fff")
  .attr("stroke-width", 2);

const hint = svg.append("text")
  .attr("x", 75).attr("y", sliderY - 16)
  .attr("font-size", 13).attr("fill", "#555")
  .text("Drag to move through the years →");

slider.append("rect")
  .attr("x", 40).attr("width", width - 80)
  .attr("y", sliderY - 25).attr("height", 50)
  .attr("fill", "transparent")
  .attr("cursor", "pointer")
  .call(d3.drag()
    .on("start drag", event => {
      hint.remove();
      const value = sliderScale.invert(event.x);
      handle.attr("cx", sliderScale(value));     // handle follows the finger smoothly…
      showYear(Math.round(value));               // …but the map changes in whole years
    })
    .on("end", () => {
      handle.transition().duration(200)
        .attr("cx", sliderScale(shownYear));     // settle onto the year's tick
    }));

// ---------- 11. Start: show the first year, no animation ----------
showYear(firstYear, true);

// ---------- Tell the article page how tall this graphic is ----------
function reportHeight() {
  parent.postMessage({ gazetteHeight: document.body.offsetHeight }, "*");
}
window.addEventListener("load", reportHeight);
window.addEventListener("resize", reportHeight);