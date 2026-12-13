// A calendar day is local to the planner. Avoid UTC shifts when importing a plan.
export const kinds = { reel: 'Рілс', post: 'Допис', story: 'Сторіс', note: 'Нотатка' };
export const states = { planned: 'Заплановано', working: 'У роботі', ready: 'Готово', published: 'Опубліковано' };
export const fields = ['date', 'kind', 'title', 'text', 'visual', 'format', 'state'];
export const clean = row => Object.fromEntries(fields.map(key => [key, row[key]]));
export const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

function calendarDay(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && iso(new Date(date + 'T12:00:00')) === date;
}

export function valid(row) {
  return !!row && calendarDay(row.date)
    && typeof row.kind === 'string' && Object.hasOwn(kinds, row.kind)
    && typeof row.state === 'string' && Object.hasOwn(states, row.state)
    && typeof row.title === 'string' && !!row.title.trim() && row.title.length <= 200
    && ['text', 'visual', 'format'].every(k => typeof row[k] === 'string'
      && row[k].length <= (k === 'format' ? 1000 : 20000));
}

export function planRows(plan, start) {
  if (!Array.isArray(plan?.items) || plan.items.length < 1 || plan.items.length > 400) {
    throw Error('Потрібен файл Content Studio з 1–400 записами.');
  }
  return plan.items.map((item, index) => {
    const invalid = () => Error('Перевір дані запису №' + (index + 1) + '.');
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalid();
    const row = clean(item);
    if (Object.hasOwn(item, 'offset')) {
      if (!Number.isInteger(item.offset) || item.offset < 0 || item.offset >= 30) throw invalid();
      if (!calendarDay(start)) throw Error('Вибери дату початку плану.');
      const day = new Date(start + 'T12:00:00');
      day.setDate(day.getDate() + item.offset);
      row.date = iso(day);
    }
    if (!valid(row)) throw invalid();
    return row;
  });
}
