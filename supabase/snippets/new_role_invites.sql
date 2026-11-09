-- Коды приглашений для новых ролей: медпункт, педагог-психолог, социальный педагог.
-- Запуск: Supabase → SQL Editor → вставить → Run. Код действует 7 дней и одноразовый.
-- Человек открывает портал → «Зарегистрироваться по коду» → вводит код, email и пароль сам.
-- Нужен ещё код — просто запустите снова.
do $$
declare
  r record;
  b bytea;
  c text;
  admin_id uuid := (select id from public.profiles where role = 'admin' order by created_at limit 1);
begin
  for r in select * from (values ('nurse'), ('psychologist'), ('social_ped')) v(role) loop
    -- новый случайный код для каждой роли; при совпадении с существующим — генерируем заново
    loop
      b := uuid_send(gen_random_uuid());
      c := '';
      for i in 0..7 loop
        -- 8 символов без похожих (0/O, 1/I), как в приложении
        c := c || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, (array[0, 1, 2, 3, 4, 5, 9, 10])[i + 1]) % 32 + 1, 1);
      end loop;
      exit when not exists (select 1 from public.invite_codes where code = c);
    end loop;
    insert into public.invite_codes (code, role, created_by, expires_at)
    values (c, r.role, admin_id, now() + interval '7 days');
  end loop;
end $$;

-- только что созданные коды
select code as "код",
  case role when 'nurse' then 'Медпункт (медсестра)' when 'psychologist' then 'Педагог-психолог' else 'Социальный педагог' end as "роль",
  to_char(expires_at at time zone 'Asia/Almaty', 'DD.MM.YYYY HH24:MI') as "действует до"
from public.invite_codes
where role in ('nurse', 'psychologist', 'social_ped') and used_by is null and created_at > now() - interval '1 minute'
order by created_at desc;
