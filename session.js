// The first snapshot must be approved by the Firestore server, even on an
// empty collection. Cached data alone must never unlock the workspace.
export function watchPlanner({ auth, db, api, reset, status, show }) {
  let generation = 0;
  let unsubscribe;
  let timer;
  let signedOutText = 'Увійди через Google, щоб відкрити планер.';

  function lock() {
    generation++;
    clearTimeout(timer);
    unsubscribe?.();
    unsubscribe = undefined;
    reset();
  }

  async function logout(message = 'Ти вийшла з планера.') {
    lock();
    const current = generation;
    signedOutText = message;
    status(message, false);
    try {
      await api.signOut(auth);
    } catch {
      if (current === generation) status('Не вдалося завершити сеанс. Закрий цю вкладку.', false);
    }
  }

  api.onAuthStateChanged(auth, user => {
    lock();
    const current = generation;
    if (!user) {
      status(signedOutText, true);
      return;
    }
    if (!user.emailVerified) {
      void logout('Потрібен підтверджений Google-акаунт.');
      return;
    }

    status('Перевіряємо доступ…', false);
    const target = api.collection(db, 'studios', user.uid, 'items');
    let approved = false;
    timer = setTimeout(() => {
      if (current === generation && !approved) {
        void logout('Немає відповіді від сервера. Перевір інтернет і спробуй знову.');
      }
    }, 20000);
    unsubscribe = api.onSnapshot(target, { includeMetadataChanges: true }, snapshot => {
      if (current !== generation) return;
      const { fromCache, hasPendingWrites } = snapshot.metadata;
      if (!approved && (fromCache || hasPendingWrites)) return;
      approved = true;
      clearTimeout(timer);
      const items = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      const message = hasPendingWrites ? 'Збереження…' : fromCache ? 'Немає зв’язку з хмарою' : 'Синхронізовано';
      show(target, items, message);
    }, error => {
      if (current !== generation) return;
      void logout(error.code === 'permission-denied'
        ? 'Цей акаунт не має доступу до планера. Вибери дозволений Google-акаунт.'
        : 'Не вдалося під’єднатися до бази. Спробуй увійти ще раз.');
    });
  }, () => {
    lock();
    status('Не вдалося перевірити сеанс. Онови сторінку.', false);
  });

  return logout;
}
