export function init(view) {
  const search = view.querySelector('#energy-search');
  const track = view.querySelector('#energy-track');
  const count = view.querySelector('#energy-count');
  const empty = view.querySelector('#energy-empty');
  const cards = [...view.querySelectorAll('article[data-energy-track]')];

  function filter() {
    const query = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const card of cards) {
      const show = (!query || card.dataset.energySearch.includes(query)) &&
        (!track.value || card.dataset.energyTrack === track.value);
      card.hidden = !show;
      if (show) matches++;
    }
    count.textContent = matches + ' / ' + cards.length + ' 部书目';
    empty.hidden = matches > 0;
  }

  search.addEventListener('input', filter);
  track.addEventListener('change', filter);
  for (const link of view.querySelectorAll('[data-track-pick]')) {
    link.addEventListener('click', () => {
      track.value = link.dataset.trackPick;
      filter();
    });
  }
  filter();
}
