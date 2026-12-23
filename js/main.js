(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionBehavior = reduceMotion ? 'auto' : 'smooth';

  // Fixed header state and the thin scroll-progress line.
  const header = document.getElementById('siteHeader');
  const progress = document.getElementById('scrollProgress');
  let scrollTicking = false;

  function updateScroll() {
    scrollTicking = false;
    const y = window.scrollY || window.pageYOffset || 0;
    if (header) {
      header.classList.toggle('is-scrolled', y > 24);
    }
    if (progress) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      progress.style.transform = `scaleX(${ratio})`;
    }
  }

  function requestScrollUpdate() {
    if (!scrollTicking) {
      scrollTicking = true;
      window.requestAnimationFrame(updateScroll);
    }
  }

  window.addEventListener('scroll', requestScrollUpdate, { passive: true });
  window.addEventListener('resize', requestScrollUpdate);
  updateScroll();

  // Scroll reveals are added only after observers are ready. Without JS, or
  // with reduced motion, every block stays fully visible.
  function initReveal() {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      return;
    }
    const items = Array.from(document.querySelectorAll('.reveal, .media-reveal'));
    if (!items.length) {
      return;
    }
    try {
      root.classList.add('motion-ready');
      const observer = new IntersectionObserver((entries, obs) => {
        let visibleIndex = 0;
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }
          entry.target.style.setProperty(
            '--reveal-delay',
            `${Math.min(visibleIndex * 65, 260)}ms`
          );
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
          visibleIndex += 1;
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -7% 0px' });
      items.forEach((item) => observer.observe(item));
    } catch (error) {
      root.classList.remove('motion-ready');
      items.forEach((item) => item.classList.add('is-visible'));
    }
  }

  // Accessible services tabs with a sliding red pill.
  function initTabs() {
    const tabsRoot = document.getElementById('servicesTabs');
    if (!tabsRoot) {
      return;
    }
    const list = tabsRoot.querySelector('[role="tablist"]');
    const pill = tabsRoot.querySelector('.tabs__pill');
    const buttons = Array.from(tabsRoot.querySelectorAll('[role="tab"]'));
    const panels = Array.from(tabsRoot.querySelectorAll('[role="tabpanel"]'));
    if (!list || buttons.length === 0 || panels.length === 0) {
      return;
    }
    let active = buttons.findIndex((button) => button.getAttribute('aria-selected') === 'true');
    if (active < 0) {
      active = 0;
    }

    function positionPill() {
      const button = buttons[active];
      if (!button || !pill) {
        return;
      }
      pill.style.width = `${button.offsetWidth}px`;
      pill.style.transform = `translateX(${button.offsetLeft}px)`;
    }

    function keepActiveVisible(button) {
      if (list.scrollWidth <= list.clientWidth + 2) {
        return;
      }
      const target = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
      list.scrollTo({ left: Math.max(0, target), behavior: motionBehavior });
    }

    function activate(index, shouldFocus) {
      active = (index + buttons.length) % buttons.length;
      buttons.forEach((button, i) => {
        const selected = i === active;
        button.setAttribute('aria-selected', selected ? 'true' : 'false');
        button.tabIndex = selected ? 0 : -1;
      });
      panels.forEach((panel, i) => {
        panel.hidden = i !== active;
      });
      positionPill();
      keepActiveVisible(buttons[active]);
      if (shouldFocus) {
        buttons[active].focus();
      }
    }

    tabsRoot.classList.add('tabs--ready');
    activate(active, false);
    buttons.forEach((button, i) => {
      button.addEventListener('click', () => activate(i, false));
    });
    list.addEventListener('keydown', (event) => {
      let next = null;
      if (event.key === 'ArrowRight') {
        next = active + 1;
      } else if (event.key === 'ArrowLeft') {
        next = active - 1;
      } else if (event.key === 'Home') {
        next = 0;
      } else if (event.key === 'End') {
        next = buttons.length - 1;
      }
      if (next !== null) {
        event.preventDefault();
        activate(next, true);
      }
    });
    window.addEventListener('resize', positionPill);
    if ('ResizeObserver' in window) {
      new ResizeObserver(positionPill).observe(list);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(positionPill).catch(() => {});
    }
    window.addEventListener('load', positionPill, { once: true });
  }

  // Compact task picker. Content comes from the generated JSON block so the
  // contact and price facts live in one source file.
  function initTaskPicker() {
    const picker = document.getElementById('taskPicker');
    const dataNode = document.getElementById('selectorData');
    if (!picker || !dataNode) {
      return;
    }
    let data;
    try {
      data = JSON.parse(dataNode.textContent || '{}');
    } catch (error) {
      return;
    }
    if (!Array.isArray(data.tasks) || !data.disc || !data.disc.options) {
      return;
    }
    const tasks = new Map(data.tasks.map((task) => [task.id, task]));
    const disc = data.disc;
    const chips = Array.from(picker.querySelectorAll('[data-task-id]'));
    const segment = document.getElementById('discSegment');
    const segmentButtons = segment
      ? Array.from(segment.querySelectorAll('[data-disc-option]'))
      : [];
    const titleEl = document.getElementById('taskResultTitle');
    const textEl = document.getElementById('taskResultText');
    const priceEl = document.getElementById('taskResultPrice');
    const noteEl = document.getElementById('taskResultNote');
    const bookButton = document.getElementById('taskBookBtn');
    if (!titleEl || !textEl || !priceEl || !noteEl || !bookButton) {
      return;
    }
    let activeVariant = 'removed';

    function moveSegmentPill() {
      if (!segment || segment.hidden) {
        return;
      }
      const pill = segment.querySelector('.segment__pill');
      const button = segmentButtons.find(
        (item) => item.getAttribute('aria-checked') === 'true'
      );
      if (!pill || !button) {
        return;
      }
      pill.style.width = `${button.offsetWidth}px`;
      pill.style.transform = `translateX(${button.offsetLeft}px)`;
    }

    function applyTask(taskId) {
      const task = tasks.get(taskId) || tasks.get('disc') || data.tasks[0];
      if (!task) {
        return;
      }
      if (task.variant) {
        const variant = disc.options[activeVariant] || disc.options.removed;
        if (segment) {
          segment.hidden = false;
        }
        titleEl.textContent = variant.title;
        textEl.textContent = variant.summary;
        const price = [variant.price_prefix, variant.price, `${variant.currency}${variant.unit}`]
          .filter(Boolean)
          .join(' ');
        priceEl.textContent = price;
        priceEl.classList.remove('is-text');
        noteEl.textContent = `${variant.badge}. ${variant.note}`;
        bookButton.dataset.openBooking = variant.booking_id;
      } else {
        if (segment) {
          segment.hidden = true;
        }
        titleEl.textContent = task.title;
        textEl.textContent = task.text;
        priceEl.textContent = task.price;
        priceEl.classList.add('is-text');
        noteEl.textContent = task.note;
        bookButton.dataset.openBooking = task.booking_id;
      }
    }

    function setTask(taskId) {
      if (!tasks.has(taskId)) {
        return;
      }
      chips.forEach((chip) => {
        chip.setAttribute('aria-pressed', chip.dataset.taskId === taskId ? 'true' : 'false');
      });
      applyTask(taskId);
      if (segment && !segment.hidden) {
        window.requestAnimationFrame(moveSegmentPill);
      }
    }

    chips.forEach((chip) => {
      chip.addEventListener('click', () => setTask(chip.dataset.taskId));
    });
    segmentButtons.forEach((button) => {
      button.addEventListener('click', () => {
        activeVariant = button.dataset.discOption || 'removed';
        segmentButtons.forEach((item) => {
          item.setAttribute('aria-checked', item === button ? 'true' : 'false');
        });
        moveSegmentPill();
        applyTask('disc');
      });
    });
    if (segment) {
      segment.addEventListener('keydown', (event) => {
        if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
          return;
        }
        event.preventDefault();
        const current = segmentButtons.findIndex(
          (item) => item.getAttribute('aria-checked') === 'true'
        );
        const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        const next = segmentButtons[(current + direction + segmentButtons.length) % segmentButtons.length];
        if (next) {
          next.click();
          next.focus();
        }
      });
      window.requestAnimationFrame(() => {
        moveSegmentPill();
        segment.classList.add('segment--ready');
      });
      window.addEventListener('resize', moveSegmentPill);
      if ('ResizeObserver' in window) {
        new ResizeObserver(moveSegmentPill).observe(segment);
      }
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(moveSegmentPill).catch(() => {});
      }
      window.addEventListener('load', moveSegmentPill, { once: true });
    }
    setTask('disc');
  }

  // Dialogs, phone mask and the in-modal booking success state.
  const bookingModal = document.getElementById('bookingModal');
  const privacyModal = document.getElementById('privacyModal');
  const bookingForm = document.getElementById('bookingForm');
  const bookingName = document.getElementById('bookingName');
  const bookingPhone = document.getElementById('bookingPhone');
  const bookingCar = document.getElementById('bookingCar');
  const bookingComment = document.getElementById('bookingComment');
  const bookingConsent = document.getElementById('bookingConsent');
  const formStatus = document.getElementById('formStatus');
  const bookingSuccess = document.getElementById('bookingSuccess');
  const bookingSuccessText = document.getElementById('bookingSuccessText');

  function syncModalBody() {
    const open = Boolean(
      (bookingModal && bookingModal.open) || (privacyModal && privacyModal.open)
    );
    document.body.classList.toggle('modal-open', open);
  }

  function openDialog(dialog) {
    if (!dialog) {
      return;
    }
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      dialog.setAttribute('open', '');
    }
    syncModalBody();
  }

  function closeDialog(dialog) {
    if (!dialog) {
      return;
    }
    if (typeof dialog.close === 'function' && dialog.open) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
    syncModalBody();
  }

  function setStatus(message, type) {
    if (!formStatus) {
      return;
    }
    formStatus.textContent = message;
    formStatus.classList.remove('is-error', 'is-success');
    if (type) {
      formStatus.classList.add(`is-${type}`);
    }
  }

  function clearValidity() {
    setStatus('', '');
    if (!bookingForm) {
      return;
    }
    bookingForm.querySelectorAll('[aria-invalid="true"]').forEach((field) => {
      field.removeAttribute('aria-invalid');
    });
  }

  function openBooking(serviceId) {
    if (!bookingModal || !bookingForm) {
      return;
    }
    bookingForm.reset();
    bookingForm.hidden = false;
    if (bookingSuccess) {
      bookingSuccess.hidden = true;
    }
    clearValidity();
    const wanted = serviceId || 'consult';
    const radios = Array.from(bookingForm.querySelectorAll('input[name="service"]'));
    const match = radios.find((radio) => radio.value === wanted) ||
      radios.find((radio) => radio.value === 'consult') || radios[0];
    if (match) {
      match.checked = true;
    }
    openDialog(bookingModal);
    window.requestAnimationFrame(() => {
      if (bookingName) {
        bookingName.focus();
      }
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    const bookingOpener = target.closest('[data-open-booking]');
    if (bookingOpener) {
      event.preventDefault();
      openBooking(bookingOpener.getAttribute('data-open-booking') || 'consult');
      return;
    }
    const privacyOpener = target.closest('[data-open-privacy]');
    if (privacyOpener) {
      event.preventDefault();
      event.stopPropagation();
      openDialog(privacyModal);
      return;
    }
    const closer = target.closest('[data-close-dialog]');
    if (closer) {
      event.preventDefault();
      closeDialog(closer.closest('dialog'));
    }
  });

  [bookingModal, privacyModal].forEach((dialog) => {
    if (!dialog) {
      return;
    }
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) {
        return;
      }
      const rect = dialog.getBoundingClientRect();
      const outside =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;
      if (outside) {
        closeDialog(dialog);
      }
    });
    dialog.addEventListener('close', syncModalBody);
    dialog.addEventListener('cancel', () => {
      window.setTimeout(syncModalBody, 0);
    });
  });

  function formatBelarusPhone(value) {
    let digits = String(value || '').replace(/\D/g, '');
    if (!digits) {
      return '';
    }
    if (digits.startsWith('80')) {
      digits = `375${digits.slice(2)}`;
    } else if (!digits.startsWith('375')) {
      digits = `375${digits}`;
    }
    digits = digits.slice(0, 12);
    const rest = digits.slice(3);
    let result = '+375';
    if (rest.length > 0) {
      result += ` (${rest.slice(0, 2)}`;
    }
    if (rest.length >= 2) {
      result += ')';
    }
    if (rest.length > 2) {
      result += ` ${rest.slice(2, 5)}`;
    }
    if (rest.length > 5) {
      result += `-${rest.slice(5, 7)}`;
    }
    if (rest.length > 7) {
      result += `-${rest.slice(7, 9)}`;
    }
    return result;
  }

  if (bookingPhone) {
    bookingPhone.addEventListener('input', () => {
      bookingPhone.value = formatBelarusPhone(bookingPhone.value);
    });
  }

  if (bookingForm && bookingName && bookingPhone && bookingConsent) {
    bookingForm.addEventListener('input', (event) => {
      const field = event.target;
      if (field instanceof Element && field.matches('[aria-invalid="true"]')) {
        field.removeAttribute('aria-invalid');
      }
    });

    bookingForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = bookingName.value.trim().replace(/\s+/g, ' ');
      const phoneDigits = bookingPhone.value.replace(/\D/g, '');
      const consentOk = bookingConsent.checked;
      const nameOk = name.length >= 2;
      const phoneOk = phoneDigits.length === 12 && phoneDigits.startsWith('375');
      let firstInvalid = null;

      [bookingName, bookingPhone, bookingConsent].forEach((field) => {
        field.removeAttribute('aria-invalid');
      });
      if (!nameOk) {
        bookingName.setAttribute('aria-invalid', 'true');
        firstInvalid = firstInvalid || bookingName;
      }
      if (!phoneOk) {
        bookingPhone.setAttribute('aria-invalid', 'true');
        firstInvalid = firstInvalid || bookingPhone;
      }
      if (!consentOk) {
        bookingConsent.setAttribute('aria-invalid', 'true');
        firstInvalid = firstInvalid || bookingConsent;
      }
      if (firstInvalid) {
        setStatus('Проверьте имя, телефон и согласие на обработку данных.', 'error');
        firstInvalid.focus();
        return;
      }

      setStatus('', '');
      if (bookingSuccessText) {
        bookingSuccessText.textContent = `${name}, спасибо! Заявка принята. Мастер свяжется с вами по телефону ${formatBelarusPhone(phoneDigits)}, уточнит детали и предложит удобное время.`;
      }
      bookingForm.hidden = true;
      if (!bookingSuccess) {
        return;
      }
      bookingSuccess.hidden = false;
      bookingSuccess.focus({ preventScroll: true });
      bookingSuccess.scrollIntoView({ block: 'nearest', behavior: motionBehavior });
    });
  }

  // Native details stay usable without JS; this handler makes taps and closing
  // other items deterministic and keeps aria-expanded in sync.
  function initFaq() {
    const items = Array.from(document.querySelectorAll('.faq-item'));
    items.forEach((item, index) => {
      const summary = item.querySelector('summary');
      const answer = item.querySelector('.faq-item__answer');
      if (!summary || !answer) {
        return;
      }
      const answerId = `faq-answer-${index + 1}`;
      answer.id = answerId;
      summary.setAttribute('aria-controls', answerId);
      summary.setAttribute('aria-expanded', item.open ? 'true' : 'false');
      item.addEventListener('toggle', () => {
        summary.setAttribute('aria-expanded', item.open ? 'true' : 'false');
      });
      summary.addEventListener('click', (event) => {
        event.preventDefault();
        const willOpen = !item.open;
        items.forEach((other) => {
          if (other !== item && other.open) {
            other.open = false;
          }
        });
        item.open = willOpen;
        summary.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
    });
  }

  initFaq();
  initTabs();
  initTaskPicker();
  initReveal();
})();
