(function () {
  customElements.define(
    "hotel-rooms",
    class extends HTMLElement {
      connectedCallback() {
        if (this.shadowRoot) return;
        const root = this.attachShadow({ mode: "open" }),
          en = this.lang === "en",
          names = en ? ["King", "Twin", "Suite"] : ["大床房", "双床房", "套房"];
        let no = Number(this.getAttribute('room')) || 306;
        let floor = Math.floor(no/100);
        const rooms = Array.from({ length: 45 }, (_, i) => ({
          floor: 2 + Math.floor(i / 9),
          no: 201 + 100 * Math.floor(i / 9) + (i % 9),
          type: [0, 1, 0, 2, 0, 1, 1, 0, 2][i % 9],
          free: (i * 7 + 3) % 11 < 5,
        }));
        const status = (r) =>
          r.free ? (en ? "Vacant" : "空闲") : en ? "Occupied" : "已住";
        root.innerHTML = `<link rel="stylesheet" href="/static/rooms.css"><header><b>${en ? "Guest rooms" : "客房一览"}</b><small>${en ? "Sample data" : "示例房态"}</small></header><div class="legend"></div><div class="building"><nav></nav><div class="floor"></div></div><footer role="status"></footer>`;
        const get = (s) => root.querySelector(s);
        const select = () => {
          const r = rooms.find((v) => v.no === no);
          this.dispatchEvent(new CustomEvent('room-selected',{bubbles:true,detail:String(no)}));
          get("footer").innerHTML =
            `<b>${r.no}</b> ${names[r.type]}<span class="${r.free ? "free" : "used"}">${status(r)}</span>`;
          root
            .querySelectorAll("[data-no]")
            .forEach((el) =>
              el.setAttribute("aria-pressed", String(+el.dataset.no === no)),
            );
        }
        function render() {
          const list = rooms.filter((r) => r.floor === floor),
            free = list.filter((r) => r.free).length;
          get("nav").innerHTML = [6, 5, 4, 3, 2]
            .map(
              (n) =>
                `<button data-level="${n}" aria-pressed="${n === floor}" aria-label="${n}F"><strong>${n}F</strong><i>${rooms.filter(r=>r.floor===n).map(r=>'<em class="'+(r.free?'free':'used')+'"></em>').join('')}</i></button>`,
            )
            .join("");
          get(".legend").innerHTML =
            `<span class="free">${en ? "Vacant" : "空闲"} ${free}</span><span class="used">${en ? "Occupied" : "已住"} ${9 - free}</span>`;
          get(".floor").innerHTML = list
            .map(
              (r) =>
                `<button data-no="${r.no}" class="unit ${r.free ? "free" : "used"}" aria-label="${r.no} ${names[r.type]} ${status(r)}"><span class="scene"><i class="wall"></i><i class="window"></i><i class="bed"></i>${r.type === 1 ? '<i class="bed twin"></i>' : r.type === 2 ? '<i class="sofa"></i>' : ""}<i class="plant"></i></span><span class="caption"><strong>${r.no}</strong> ${names[r.type]}</span></button>`,
            )
            .join("");
          select();
        }
        root.addEventListener("click", (e) => {
          const el = e.target.closest("button");
          if (!el) return;
          if (el.dataset.level) {
            floor = +el.dataset.level;
            no = floor * 100 + 1;
            render();
            get(`[data-level="${floor}"]`).focus({ preventScroll: true });
          } else {
            no = +el.dataset.no;
            select();
          }
        });
        render();
      }
    },
  );
})();
