-- Студент может отменить не только отправленную, но и одобренную (ещё не выданную) заявку:
-- экземпляр освобождается для других. Выданную книгу отменить нельзя — её возвращают библиотекарю.
drop policy if exists book_loans_update_student on public.book_loans;
create policy book_loans_update_student on public.book_loans for update to authenticated
  using (student_id = auth.uid() and status in ('requested', 'approved'))
  with check (student_id = auth.uid() and status = 'cancelled');

notify pgrst, 'reload schema';
