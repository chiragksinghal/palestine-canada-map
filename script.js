// ---------- 1. Basic settings ----------
const width = 960;
const height = 400;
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
const interpolate = d3.geoInterpolate(origin, destination);
const routePoints = d3.range(0, 1.01, 0.01).map(t => project(interpolate(t)));

svg.append("path")
  .attr("class", "route")
  .attr("d", d3.line()(routePoints));

// ---------- 5. Endpoint markers ----------
const [ox, oy] = project(origin);
const [dx, dy] = project(destination);
svg.append("circle").attr("cx", ox).attr("cy", oy).attr("r", 5).attr("fill", "#c0392b");
svg.append("circle").attr("cx", dx).attr("cy", dy).attr("r", 5).attr("fill", "#2c3e50");

// ---------- TEST: London, Ontario (delete once alignment is confirmed) ----------
const [tx, ty] = project([-81.25, 42.98]);
svg.append("circle").attr("cx", tx).attr("cy", ty).attr("r", 3).attr("fill", "lime");

// ---------- 6. One moving dot ----------
const duration = 4000;
const dot = svg.append("circle").attr("r", 4).attr("fill", "#c0392b");

d3.timer(elapsed => {
  const t = (elapsed % duration) / duration;
  const [px, py] = project(interpolate(t));
  dot.attr("cx", px).attr("cy", py);
});
// ---------- Tell the article page how tall this graphic is ----------
function reportHeight() {
  parent.postMessage({ gazetteHeight: document.body.offsetHeight }, "*");
}
window.addEventListener("load", reportHeight);
window.addEventListener("resize", reportHeight);