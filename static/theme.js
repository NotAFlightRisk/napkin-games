try {
  const { theme, motion } = JSON.parse(localStorage.getItem('napkin:settings')) ?? {};
  if (theme && theme !== 'system') document.documentElement.dataset.theme = theme;
  if (motion) document.documentElement.dataset.motion = motion;
} catch {}
