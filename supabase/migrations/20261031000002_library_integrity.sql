-- Библиотека: правила выдачи на уровне БД (раньше их проверял только серверный код приложения,
-- а студент мог обратиться к БД напрямую). Здесь же — допустимые переходы статусов и контроль экземпляров.
create or replace function public.book_loans_guard()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_role text;
  v_limit int;
  v_active int;
  v_total int;
  v_taken int;
  v_today date := (now() at time zone 'Asia/Almaty')::date;
begin
  if tg_op = 'INSERT' then
    if new.status = 'requested' then
      select role into v_role from public.profiles where id = new.student_id;
      v_limit := case when v_role = 'teacher' then 5 else 3 end;

      if exists (
        select 1 from public.book_loans
        where student_id = new.student_id and status = 'issued' and due_date < v_today
      ) then
        raise exception 'Есть просроченные книги: сначала верните их в библиотеку' using errcode = 'P0001';
      end if;

      select count(*) into v_active from public.book_loans
      where student_id = new.student_id and status in ('requested', 'approved', 'issued');
      if v_active >= v_limit then
        raise exception 'Достигнут лимит книг (%)', v_limit using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.student_id is distinct from old.student_id or new.book_id is distinct from old.book_id then
    raise exception 'Нельзя менять читателя или книгу в заявке' using errcode = 'P0001';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'requested' and new.status in ('approved', 'rejected', 'cancelled'))
      or (old.status = 'approved' and new.status in ('issued', 'rejected', 'cancelled'))
      or (old.status = 'issued' and new.status = 'returned')
    ) then
      raise exception 'Недопустимый переход статуса: % → %', old.status, new.status using errcode = 'P0001';
    end if;

    if new.status = 'approved' then
      -- блокируем книгу, чтобы два одобрения подряд не заняли один и тот же экземпляр
      select total_copies into v_total from public.books where id = new.book_id for update;
      select count(*) into v_taken from public.book_loans
      where book_id = new.book_id and status in ('approved', 'issued') and id <> new.id;
      if v_taken >= coalesce(v_total, 0) then
        raise exception 'Свободных экземпляров этой книги нет' using errcode = 'P0001';
      end if;
    end if;

    if new.status = 'issued' then
      if new.due_date is null or new.due_date < v_today then
        raise exception 'Укажите срок возврата не раньше сегодняшнего дня' using errcode = 'P0001';
      end if;
      if new.issued_at is null then new.issued_at := now(); end if;
    end if;

    if new.status = 'returned' and new.returned_at is null then
      new.returned_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists book_loans_guard on public.book_loans;
create trigger book_loans_guard
  before insert or update on public.book_loans
  for each row execute function public.book_loans_guard();

-- в каталоге нельзя уменьшить число экземпляров ниже числа занятых
create or replace function public.books_copies_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_taken int;
begin
  if new.total_copies < 1 then
    raise exception 'Экземпляров должно быть не меньше одного' using errcode = 'P0001';
  end if;
  if new.total_copies < old.total_copies then
    select count(*) into v_taken from public.book_loans where book_id = new.id and status in ('approved', 'issued');
    if new.total_copies < v_taken then
      raise exception 'Нельзя оставить меньше экземпляров, чем сейчас занято (%)', v_taken using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists books_copies_guard on public.books;
create trigger books_copies_guard before update on public.books
  for each row execute function public.books_copies_guard();

notify pgrst, 'reload schema';
