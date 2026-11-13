// Требования к паролю — одни и те же на сервере (регистрация, смена) и в браузере (подсказка, сброс).
// Не меньше 8 символов, хотя бы одна буква и одна цифра. В Supabase то же самое:
// minimum_password_length = 8, password_requirements = "letters_digits".
export const MIN_PASSWORD = 8

export function passwordProblem(p: string): 'short' | 'weak' | null {
  if (p.length < MIN_PASSWORD) return 'short'
  if (!/\p{L}/u.test(p) || !/\d/.test(p)) return 'weak'
  return null
}
