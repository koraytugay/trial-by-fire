// The page links: "Current quest" opens the quest you played last.
(function () {
    'use strict';
    const a = document.getElementById('current-quest');
    if (!a || a.getAttribute('aria-current')) return; // on the quest page it already points at itself
    const n = Store.getPref('lastQuest', 101);
    a.href = 'play.html?q=' + n;
    a.title = 'Quest #' + n;
})();
