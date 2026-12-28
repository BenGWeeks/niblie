const sharp = require(
  require.resolve("sharp", {
    paths: [require("node:path").resolve(__dirname, "../../apps/web")],
  }),
);
(async () => {
  for (let i = 0; i < 180; i++) {
    let a = (i * Math.PI) / 90,
      bob = 9 * Math.cos(4 * a),
      tail = 55 * Math.sin(2 * a),
      eye = 1 + 6 * Math.min(1, Math.abs(Math.sin(a)) * 9);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540">
<rect width="960" height="540" fill="#f7e5c8"/><rect y="345" width="960" height="195" fill="#d7ae88"/>
<rect x="76" y="54" width="235" height="214" rx="10" fill="#a9d6d8" stroke="#fffaf1" stroke-width="16"/>
<circle cx="244" cy="106" r="32" fill="#fff2bc"/><path d="M194 50V268 M75 165H315" stroke="#fffaf1" stroke-width="11"/>
<ellipse cx="505" cy="427" rx="315" ry="67" fill="#94ac99"/>
<path d="M418 370 Q210 390 ${251 + tail} 228" stroke="#e07a28" stroke-width="44" fill="none" stroke-linecap="round"/>
<ellipse cx="434" cy="326" rx="115" ry="91" fill="#f29235"/>
<path d="M438 331V411M504 320V411" stroke="#eb8731" stroke-width="41" stroke-linecap="round"/>
<g transform="translate(528 ${266 + bob}) rotate(${6 + 5 * Math.sin(4 * a)})">
<path d="M-77 -14L-81 -108L-25 -72H30L83 -108L76 -14" fill="#e57721"/>
<ellipse rx="93" ry="81" fill="#ff9f37"/><path d="M-24 -73L-19 -45M2 -76V-44M28 -71L22 -45" stroke="#c15a1d" stroke-width="9" stroke-linecap="round"/>
<ellipse cx="-35" cy="2" rx="6" ry="${eye}" fill="#29231f"/><ellipse cx="41" cy="2" rx="6" ry="${eye}" fill="#29231f"/>
<ellipse cx="1" cy="39" rx="46" ry="29" fill="#ffebca"/><path d="M-9 21H14L3 33Z" fill="#863e2c"/>
<path d="M-45 29l-67 -9M-45 39l-70 8M49 29l67 -9M49 39l70 8" stroke="#654326" stroke-width="3"/>
</g>
<path d="M515 378H702L683 432H535Z" fill="#286961"/><ellipse cx="608" cy="377" rx="94" ry="14" fill="#174f4b"/>
<ellipse cx="608" cy="373" rx="64" ry="11" fill="#925731"/>
<rect x="653" y="35" width="270" height="53" rx="26" fill="#174f4b"/><circle cx="680" cy="62" r="8" fill="#ffe7a8"/>
<text x="701" y="70" font-size="23" font-family="sans-serif" fill="white">DEMO · 00:0${Math.floor(i / 18)}</text>
</svg>`;
    let buf = await sharp(Buffer.from(svg)).png().toBuffer();
    if (!process.stdout.write(buf))
      await new Promise((r) => process.stdout.once("drain", r));
  }
})();
