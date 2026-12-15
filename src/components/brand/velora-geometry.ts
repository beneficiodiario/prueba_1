/**
 * Geometría del logo de Velora (rejilla de 1024×1024), única fuente para los SVG, los iconos y
 * los componentes. Sin dependencias: también la importa `scripts/generate-icons.mjs`.
 */

/** Silueta del icono: cuadrado de esquinas continuas. */
export const TILE = "M265 0L759 0C931 0 1024 93 1024 265L1024 759C1024 931 931 1024 759 1024L265 1024C93 1024 0 931 0 759L0 265C0 93 93 0 265 0Z";

/** Onda inferior del fondo. */
export const WAVE = "M-0.4 927.9C136.8 883.4 274 896.2 368.3 825C437 771.9 497 690.4 565.6 649.2C659.9 590 745.7 566 831.5 534.3C917.2 503.4 985.8 454.5 1025.3 405.7L1025.3 1025.7L-0.4 1025.7Z";

/** Trazo izquierdo de la V. */
export const V_LEFT = "M182.7 245.3L306.6 245.3C339 245.3 372 266.8 382.9 285.6L506.4 494C477.7 523.6 431.4 585.8 415.5 623.5L414.2 621.8C402.7 608.5 392.4 594.3 385.1 582.1Z";

/** El mismo trazo, separado del derecho: versiones a una tinta, donde no hay degradado que los distinga. */
export const V_LEFT_CUT = "M182.7 245.3L306.6 245.3C339 245.3 372 266.8 382.9 285.6L494 476.4C463.1 508.1 417.2 569.5 402.2 606.3C396.2 598.6 390.6 591.3 385.1 582.1Z";

/** Trazo derecho de la V, acabado en flecha. */
export const V_RIGHT = "M414.2 621.8C429.4 583.4 476 520.9 505.1 491C596.3 394 639.3 354.6 744.4 273.2C728.5 270.2 711.4 269.1 693.8 269.3C741.6 245.2 778.4 233.4 846.5 208.1C849.9 206.9 852.4 208.4 852 211.8L838 354.6C837.7 357.9 836.2 358.1 834.6 355.7L799.4 305.3L619.6 575C603.6 599.2 567.1 642.4 519.3 642.4L455.8 642.4C437.8 642.4 424.1 633.8 414.2 621.8Z";

/** Filo de luz en el pliegue. */
export const V_FOLD = "M414.2 621.8C429.4 583.4 476 520.9 505.1 491C479.8 523.1 438.7 584 414.2 621.8Z";

/** Letras de VELORA (la A es una V invertida, sin travesaño). Relleno `evenodd`. */
export const LETTERS = [
  { id: "v", d: "M96.5 710.1L115.4 710.1C125.6 710.1 129.5 712.3 134.2 721.3L168.7 787.7L202.7 721.3C207.4 712.3 211.2 710.1 221.5 710.1L239.3 710.1L187.8 802.7C184.8 807.9 179.7 818.7 168.1 818.7C156.1 818.7 151.5 807.9 148.6 802.7Z" },
  { id: "e", d: "M265.3 710.5L357.6 710.5L357.6 730.4L290.6 730.4L290.6 753.8L347 753.8L347 773.1L290.6 773.1L290.6 796.1L358.1 796.1L358.1 816L273.2 816C268.4 816 265.3 813 265.3 807.9Z" },
  { id: "l", d: "M393.9 710.5L420.1 710.5L420.1 795.3L488.6 795.3L488.6 816L401.8 816C397.1 816 393.9 813 393.9 807.9Z" },
  { id: "o", d: "M574.9 708.4C610.9 708.4 640.1 733.1 640.1 763.5C640.1 794 610.9 818.7 574.9 818.7C538.8 818.7 509.6 794 509.6 763.5C509.6 733.1 538.8 708.4 574.9 708.4ZM574.6 729.8C596.2 729.8 613.6 745 613.6 763.7C613.6 782.5 596.2 797.7 574.6 797.7C553.1 797.7 535.6 782.5 535.6 763.7C535.6 745 553.1 729.8 574.6 729.8Z" },
  { id: "r", d: "M669.9 710.5L735.4 710.5C754.7 710.5 772.8 723 772.8 745.3C772.8 767.6 754.5 777.1 743.6 778.7L778.7 816L747.4 816L714.8 781.3L694.6 781.3L694.6 816L669.9 816ZM694.6 730.4L694.6 763.3L726.8 763.3C741.2 763.3 747.9 756.9 747.9 746.6C747.9 736.2 741.2 730.4 726.8 730.4Z" },
  { id: "a", d: "M798.4 816L848 720.4C851.2 714.4 854.6 708.4 863.7 708.4C872.6 708.4 876.5 714.4 879.6 720.4L930.8 816L913.8 816C904.4 816 901.8 815.2 897.5 807.5L864.1 743.8L831.3 807.5C827.2 815.2 823.7 816 814.7 816Z" },
] as const;

export interface BrandGradient {
  id: string;
  type: "linear" | "radial";
  /** Lineal: x1, y1, x2, y2. Radial: cx, cy, r. */
  at: readonly number[];
  /** Posición, color y opacidad (1 si falta). */
  stops: readonly (readonly [offset: number, color: string, opacity?: number])[];
}

/** Degradados del símbolo a color (fondo oscuro). */
export const MARK_GRADIENTS: readonly BrandGradient[] = [
  {
    id: "izq-g",
    type: "linear",
    at: [291, 360, 403, 610],
    stops: [[0, "#fdfdfd"], [0.25, "#effbfc"], [0.41, "#d8f8f8"], [0.53, "#c0f6f5"], [0.63, "#9eeeee"], [0.8, "#6aeae8"], [0.9, "#38dcda"], [1, "#14d6d7"]],
  },
  {
    id: "der-g",
    type: "linear",
    at: [424, 613, 844, 219],
    stops: [[0, "#f1f8fd"], [0.12, "#dcf3fa"], [0.3, "#b7f1f9"], [0.42, "#9cf2f3"], [0.6, "#73f1ed"], [0.8, "#54ede4"], [1, "#66f7e8"]],
  },
  { id: "der-azul", type: "radial", at: [655, 560, 195], stops: [[0, "#2fbdf8", 0.95], [0.35, "#2fbdf8", 0.68], [0.7, "#2fbdf8", 0.19], [1, "#2fbdf8", 0]] },
  { id: "der-turquesa", type: "radial", at: [715, 425, 120], stops: [[0, "#22d0de", 0.75], [0.35, "#22d0de", 0.54], [0.7, "#22d0de", 0.15], [1, "#22d0de", 0]] },
];

/** Caja (x, y, ancho, alto) del símbolo y del nombre dentro de la rejilla. */
export const MARK_BOX = [182.7, 207.5, 669.3, 434.9] as const;
export const WORD_BOX = [96.5, 708.4, 834.3, 110.3] as const;
