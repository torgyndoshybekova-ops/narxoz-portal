// Фильтр имён: сообщения пользователю и раздел на странице «Безопасность»
export const names = {
  'nm.v_bad': ['Имя содержит недопустимые слова. Укажите настоящее имя.', 'Атыңызда жол берілмейтін сөздер бар. Шын атыңызды жазыңыз.', 'The name contains inappropriate words. Please enter your real name.'],
  'nm.v_reserved': ['Имя похоже на служебное — укажите своё настоящее имя.', 'Бұл атау қызметтік атауға ұқсайды — шын атыңызды жазыңыз.', 'This looks like a system name — please enter your real name.'],
  'nm.v_chars': ['Имя может содержать только буквы, пробелы, дефис, точку и апостроф.', 'Атта тек әріптер, бос орын, сызықша, нүкте және апостроф болуы мүмкін.', 'A name can contain only letters, spaces, hyphens, dots and apostrophes.'],
  'nm.v_ok': ['подходит', 'жарамды', 'allowed'],
  'nm.title': ['Фильтр имён', 'Аттар сүзгісі', 'Name filter'],
  'nm.count': ['{n} слов', '{n} сөз', '{n} words'],
  'nm.hint': ['Мат, оскорбления и служебные имена («Администратор», «Поддержка») нельзя поставить в имя профиля. Проверяет база данных, обойти через сайт нельзя. Старые имена не меняются — проверяется только новое имя.', 'Профиль атына балағат, қорлайтын сөздер мен қызметтік атауларды («Әкімші», «Қолдау») қоюға болмайды. Дерекқор тексереді, сайт арқылы айналып өту мүмкін емес. Бұрынғы аттар өзгермейді — тек жаңа ат тексеріледі.', 'Profanity, insults and system names (“Administrator”, “Support”) can’t be used as a profile name. The database checks this, so it can’t be bypassed through the site. Existing names stay as they are — only a new name is checked.'],
  'nm.test_ph': ['Проверить имя, например «Иван Петров»', 'Атты тексеру, мысалы «Асан Үсенов»', 'Check a name, e.g. “John Smith”'],
  'nm.test': ['Проверить', 'Тексеру', 'Check'],
  'nm.word_ph': ['Новое слово или корень', 'Жаңа сөз немесе түбір', 'New word or root'],
  'nm.add': ['Добавить', 'Қосу', 'Add'],
  'nm.remove': ['Удалить из списка', 'Тізімнен өшіру', 'Remove from the list'],
  'nm.k_root': ['Часть слова', 'Сөздің бөлігі', 'Part of a word'],
  'nm.k_word': ['Только целое слово', 'Тек тұтас сөз', 'Whole word only'],
  'nm.k_reserved': ['Служебные имена (можно только админу)', 'Қызметтік атаулар (тек әкімшіге)', 'System names (admin only)'],
  'fb.nm_word_bad': ['Слово должно быть от 2 до 40 символов', 'Сөз 2–40 таңбадан тұруы керек', 'The word must be 2 to 40 characters long'],
} as const
