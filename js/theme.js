// Light, dark, or follow the device. Loaded in <head> so the page never flashes the wrong colours.
// The choice is kept on this device only (localStorage), like a phone's own display setting.

const Theme = {
  KEY: 'daily-log-theme',
  CHOICES: ['system', 'light', 'dark'],
  // The browser bar colour: the page background in each mode.
  BAR: { light: '#F5F6F8', dark: '#0E1014' },
  media: window.matchMedia('(prefers-color-scheme: dark)'),

  get choice() {
    try {
      const saved = localStorage.getItem(this.KEY);
      return this.CHOICES.includes(saved) ? saved : 'system';
    } catch {
      return 'system';
    }
  },

  set(choice) {
    try {
      localStorage.setItem(this.KEY, choice);
    } catch {
      // Private mode or storage blocked: the choice still applies until the page reloads.
    }
    this.apply(choice);
  },

  // Sets data-theme="light" or "dark" on <html>; the colour variables in index.html follow it.
  apply(choice = this.choice) {
    const mode = choice === 'system' ? (this.media.matches ? 'dark' : 'light') : choice;
    document.documentElement.dataset.theme = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', this.BAR[mode]);
  },
};

Theme.apply();
Theme.media.addEventListener('change', () => {
  if (Theme.choice === 'system') Theme.apply('system');
});
