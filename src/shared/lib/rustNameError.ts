// Rust 1.26, contracts/src/auth.rs, is_invisible. Помимо форматных знаков
// запрещены заполнители, соединитель графем и селекторы вариантов, включая дополнительные.
const forbidden =
  /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180D\u180F\u2800\u3164\uFE00-\uFE0F\uFFA0\u{E0100}-\u{E01EF}]/u;

/** Проверять исходную строку до trim(), чтобы не потерять U+FEFF. */
export function rustNameError(value: string) {
  return forbidden.test(value) ? 'Уберите управляющие и невидимые символы' : undefined;
}
