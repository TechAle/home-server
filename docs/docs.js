(() => {
  const root = document.documentElement;
  const THEME_KEY = 'hs-docs-theme';

  // ---- theme ----------------------------------------------------------
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'light' || stored === 'dark') {
    root.dataset.theme = stored;
  } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    root.dataset.theme = 'dark';
  }

  const themeButton = document.getElementById('theme-toggle');
  const syncThemeIcon = () => {
    if (!themeButton) return;
    themeButton.textContent = root.dataset.theme === 'dark' ? '☀' : '☾';
    themeButton.setAttribute(
      'aria-label',
      root.dataset.theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro',
    );
  };
  syncThemeIcon();

  themeButton?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, root.dataset.theme);
    syncThemeIcon();
  });

  // ---- mobile sidebar -------------------------------------------------
  const sidebar = document.getElementById('sidebar');
  const menuButton = document.getElementById('menu-toggle');

  menuButton?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
  });

  sidebar?.addEventListener('click', event => {
    if (event.target.closest('a')) {
      sidebar.classList.remove('open');
    }
  });

  // ---- scrollspy ------------------------------------------------------
  const navLinks = Array.from(
    document.querySelectorAll('.sidebar nav a[href^="#"]'),
  );
  const sections = navLinks
    .map(link => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  const setActive = id => {
    navLinks.forEach(link => {
      link.classList.toggle(
        'active',
        link.getAttribute('href') === `#${id}`,
      );
    });
  };

  if ('IntersectionObserver' in window) {
    const visible = new Map();
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          visible.set(entry.target.id, entry.isIntersecting);
        }
        let current = '';
        for (const section of sections) {
          if (visible.get(section.id)) {
            current = section.id;
            break;
          }
        }
        if (current) setActive(current);
      },
      { rootMargin: '-10% 0px -75% 0px', threshold: 0 },
    );
    sections.forEach(section => observer.observe(section));
  }

  // ---- copy buttons ---------------------------------------------------
  document.querySelectorAll('.code').forEach(block => {
    const button = document.createElement('button');
    button.className = 'copy';
    button.type = 'button';
    button.textContent = 'Copia';
    block.appendChild(button);

    button.addEventListener('click', async () => {
      const code = block.querySelector('code');
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.innerText);
        button.textContent = 'Copiato';
      } catch {
        button.textContent = 'Errore';
      }
      window.setTimeout(() => {
        button.textContent = 'Copia';
      }, 1200);
    });
  });
})();
