/* TM 3D THEME — tilt + reveal */
(function(){
  "use strict";

  var CARD_SEL = ".card, .box, .paybox, .contact, .stat, .order, .panel";
  var REV_SEL  = ".card, .box, .paybox, .contact, .contact-item, .stat, .order, .panel, h2, .section-title, .section-intro, .sub, .lead, .price, .book-price";

  function bind(el){
    el.addEventListener("pointermove", function(e){
      if (e.pointerType === "touch") return;
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      el.style.setProperty("--mx", (px*100).toFixed(1) + "%");
      el.style.setProperty("--my", (py*100).toFixed(1) + "%");
      var rx = (0.5 - py) * 11;
      var ry = (px - 0.5) * 13;
      el.style.transform = "perspective(900px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) translateZ(10px)";
    });
    el.addEventListener("pointerleave", function(){ el.style.transform = ""; });
    el.addEventListener("pointercancel", function(){ el.style.transform = ""; });
  }

  function start(){
    document.querySelectorAll(CARD_SEL).forEach(bind);

    var t = document.querySelectorAll(REV_SEL);
    t.forEach(function(el){ el.classList.add("tm-rev"); });

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function(en){
        en.forEach(function(x){
          if (x.isIntersecting) { x.target.classList.add("tm-in"); io.unobserve(x.target); }
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
      t.forEach(function(el){ io.observe(el); });
    } else {
      t.forEach(function(el){ el.classList.add("tm-in"); });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
