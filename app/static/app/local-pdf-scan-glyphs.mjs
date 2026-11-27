// Reference shapes from Steinberg Bravura (SIL Open Font License, local-pdf-glyphs-license.txt).
// Width, height and baseline offset in staff spaces, followed by 18-bit raster rows.
const shapes = {
  treble: [2.688, 7.031, -4.406, "1800,3c00,3e00,7e00,6e00,4700,4300,4300,4100,6100,7100,7100,3900,3f00,1f00,f80,fc0,7e0,3f0,2f8,67c,63e,41e,7f0e,ff87,1ffc7,3ffc7,3cce3,388e3,30863,30843,308c6,19984,d81c,7070,3fc0,1000,3000,3000,3000,20f0,21f0,21f8,31f0,10f0,1870,7c0"],
  bass: [2.781, 3.625, -1.062, "3f0,f0c,11e06,39e02,3bc1f,3c3f,3c3f,3c3f,3c3e,3bc0c,3bc00,1c00,1e00,e00,f00,700,380,1c0,e0,70,18,6,1"],
  cClef: [2.812, 4.062, -2.031, "7e27,e327,1c7a7,3c7a7,3c727,3c027,3c027,3c027,1c327,1c327,ef27,3fa7,3e7,3e7,3fa7,ef27,1c327,1c327,3c027,3c027,3c027,3c727,3c7a7,1c7a7,e327,7e27"],
  sharp: [1.000, 2.812, -1.406, "3000,3000,3000,3010,3030,3030,3030,3030,3030,3030,3f030,3f830,3fc30,3ff30,3fff8,3fffc,1ffff,7fff,3fff,31ff,307f,303f,303b,3030,3030,3030,37030,3f030,3f030,3fc30,3ff30,3fff8,3fffc,1ffff,7fff,3fff,31ff,303f,303f,303b,3030,3030,3030,3030,3030,3030,30,30,30,10"],
  flat: [0.906, 2.500, -1.781, "e,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,f,e0f,3f8f,ffff,1ffff,1ffff,3f87f,3f01f,3f00f,3f00f,3f00f,3f00f,3f00f,1f00f,f80f,f80f,7c0f,3e0f,1f0f,f8f,7cf,3ff,1ff,7f,3f,1e,e,2"],
  natural: [0.688, 2.719, -1.375, "7,f,f,f,f,f,f,f,f,f,f,f,3f00f,3ff8f,3ffff,3ffff,3ffff,3ffff,3ffff,3ffff,3c07f,3c01f,3c00f,3c00f,3c00f,3c00f,3c00f,3c00f,3e00f,3f80f,3ffff,3ffff,3ffff,3ffff,3ffff,3ffff,3ffff,3ffff,3c03f,3c003,3c000,3c000,3c000,3c000,3c000,3c000,3c000,3c000,3c000,1c000"],
  quarterRest: [1.094, 3.000, -1.500, "c,1c,3c,78,f8,1f0,3e0,7e0,fe0,fc0,1fc0,3fc0,7fc0,7fc0,ffe0,7fe0,7ff0,3ff0,3ff8,1ffc,1ffe,ffe,ffe,7fc,7f8,7f0,7e0,7e0,7c0,f80,f80,1f00,3ff8,3ffc,7ffe,ffff,1ffff,1ffff,383ff,ff,ff,fe,7e,7c,f8,f0,1e0,7c0,780"],
  eighthRest: [1.000, 1.719, -0.719, "78,300fe,381fe,3c1ff,1e3ff,1ffff,1ffff,1ffff,fffe,f1f8,f000,7800,7800,7c00,3c00,3c00,3c00,3e00,1e00,1e00,1f00,1f00,f00,f80,f80,780,7c0,7c0,3e0,3e0,3e0"],
  sixteenthRest: [1.281, 2.719, -0.719, "3c0,307e0,38ff0,1eff0,1fff0,1ffe0,1ffe0,e380,e000,e000,f000,7000,7000,7000,381c,387e,3c7f,1cff,1fff,1fff,ffe,e7c,f00,f00,700,780,780,380,3c0,3c0,1c0,1e0,1e0,1e0,f0,f0,f0,70"],
  whole: [1.688, 1.000, -0.500, "1fe0,7c3c,1f81e,3f01f,3e01f,3e01f,3e01f,3e03f,1e07e,f0fc,3ff0"],
  half: [1.188, 1.000, -0.500, "7f00,ffe0,1fff0,383f8,300fc,3003e,3801e,1c00f,1e007,1f003,fc03,7f07,3ffe,1ffc,3f8"],
  black: [1.188, 1.000, -0.500, "7f00,ffc0,1fff0,3fff8,3fffc,3fffe,3fffe,1ffff,1ffff,ffff,ffff,3fff,1ffe,ffc,1f8"],
  common: [1.719, 2.031, -1.031, "f00,3be0,40f0,e078,1f87c,1f83e,1fc3e,1fc3e,f83f,703f,3f,3f,3f,3003f,3003e,1003e,1807c,807c,e0f8,3ff0,1fc0"],
  cut: [1.688, 2.906, -1.469, "100,180,180,180,180,1fc0,63f0,c1f8,f1fc,1f9bc,1f9be,1fdbe,1fd9f,f99f,719f,19f,19f,2019f,301bf,301bf,101be,101be,181fc,c1f8,71f0,1fe0,180,180,180,180,100"],
  digit0: [1.750, 2.000, -1.000, "fc0,3ff0,7cf8,f87c,f87c,1f03e,1f03e,3f03e,3f03f,3f03f,3f03f,3f03f,3f03f,3f03e,1f03e,1f87e,f87c,f87c,7cf8,3ff0,fc0"],
  digit1: [1.219, 2.000, -1.000, "7fc0,7fc0,7fc0,7fe0,7ff0,7ff0,7ff0,7ff8,7ff8,7ff8,7fdc,7fdc,7fce,7fc6,7fc7,7fc3,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,7fc0,ffe0,3fff8,1fff8"],
  digit2: [1.656, 2.062, -1.031, "fe0,7f78,f80c,1f81e,3f03f,3f07f,3f87f,3f87f,3f87e,1fc3c,fe00,7f00,f80,1c0,70,30ff8,1bffc,1fffe,1fffe,ffdf,ff07,3c02"],
  digit3: [1.562, 2.031, -1.000, "7c0,3ff8,7c1c,fc1e,1f87e,1f8ff,1f8fe,1f87e,fc3c,7e00,1fe0,3fe0,fe00,1fc00,3f83c,3f87e,3f87f,3f87f,1f87f,1fc3f,fc3e,7ffc,ff0"],
  digit4: [1.750, 2.031, -1.031, "1fc0,1fc0,fc0,fe0,27e0,33e0,39f0,3cf0,3ef0,3e78,3e38,3e1c,3e0e,3f0e,3ffff,3f00,3e00,3e00,3f00,ffc0,ffc0"],
  digit5: [1.469, 2.000, -1.000, "f8fc,fffe,fffe,7ffe,7ffe,1ffe,6,6,6,3ff6,7fbe,fe0e,1fc06,1f800,3f83c,3f87e,3f8ff,3f8ff,3f8ff,3f8ff,1f87f,1fc3e,fe3e,7ffc,1ff0"],
  digit6: [1.594, 2.031, -1.031, "1f00,7be0,f8f0,1f8f8,1fc7c,1fc7c,f87e,787e,7e,3f,3f7f,ffff,1f8ff,3f87f,3f07f,3f07f,3f07e,3f07e,3f07c,1f87c,f8f8,7cf0,1fc0"],
  digit7: [1.625, 2.000, -1.000, "203e0,307f9,39fff,3ffff,3ffff,1ffc7,1ff83,1ff03,e001,f000,7800,7c00,7e00,3f00,3f80,1f80,1fc0,1fc0,1fe0,1fe0,1fe0,fe0"],
  digit8: [1.625, 2.062, -1.031, "fe0,7cf8,e01c,1c01e,1c01e,1c01f,1c03f,e0ff,f7fe,7ffe,fffc,1fff8,1fff8,3ff9c,3fc0e,3f807,3f007,3f007,1f007,1f00e,f01e,7ffc,ff0"],
  digit9: [1.594, 2.000, -1.000, "fe0,3cf8,787c,f87e,f83e,1f83f,1f83f,3f83f,3f87f,3f87e,3fc7e,3fffc,3f7f8,3f1e0,3f000,1f078,1f8fc,1f8fc,f8fe,787c,3c7c,1f78,3e0"],
};

export const glyphs = Object.fromEntries(Object.entries(shapes).map(([name, [width, height, top, bits]]) =>
  [name, {width, height, top, rows: bits.split(",").map(row => parseInt(row, 16))}]
));
