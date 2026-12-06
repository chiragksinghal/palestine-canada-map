(function () {
  document.querySelectorAll(".gazette-embed").forEach(div => {
    if (div.querySelector("iframe")) return;     // don't build it twice

    const frame = document.createElement("iframe");
    frame.src = div.dataset.src;
    frame.title = div.dataset.title || "Interactive graphic";
    frame.setAttribute("scrolling", "no");
    frame.style.cssText = "width:100%; border:0; display:block; aspect-ratio:960/480;";
    div.appendChild(frame);

    // Listen for the graphic reporting its height, and resize to match
    window.addEventListener("message", e => {
      if (e.source === frame.contentWindow && e.data && e.data.gazetteHeight) {
        frame.style.aspectRatio = "auto";
        frame.style.height = e.data.gazetteHeight + "px";
      }
    });
  });
})();