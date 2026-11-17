// Роли без доступа к учебным разделам (оценки, посещаемость, ДЗ, дипломы, похвалы):
// у них нет этих пунктов в меню, а при ручном вводе адреса они видели пустые/чужие экраны.
// медпункт, психолог, соцпедагог и IT-техник работают в своих разделах — к оценкам доступа нет
export const NON_ACADEMIC_ROLES = ['guard', 'library', 'canteen', 'smm', 'nurse', 'psychologist', 'social_ped', 'tech', 'janitor']

export const isNonAcademic = (role: string | null | undefined) => !!role && NON_ACADEMIC_ROLES.includes(role)
