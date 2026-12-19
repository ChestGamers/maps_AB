(function () {
  var ADMIN_PASSWORD = '1234';
  var ADMIN_STORAGE_KEY = 'map_admin_pass';

  function isAdmin() {
    try {
      return localStorage.getItem(ADMIN_STORAGE_KEY) === ADMIN_PASSWORD;
    } catch (e) {
      return false;
    }
  }

  function applyAdminSession(pass) {
    try { localStorage.setItem(ADMIN_STORAGE_KEY, pass); } catch (e) {}
    location.reload();
  }

  function clearAdminSession() {
    try { localStorage.removeItem(ADMIN_STORAGE_KEY); } catch (e) {}
    location.reload();
  }

  function openAdminModal(forceMode) {
    var modal = document.getElementById('admin-modal');
    var titleEl = document.getElementById('admin-modal-title');
    var descEl = document.getElementById('admin-modal-desc');
    var loginFieldsEl = document.getElementById('admin-login-fields');
    var passInput = document.getElementById('admin-password-input');
    var errEl = document.getElementById('admin-modal-error');
    var confirmBtn = document.getElementById('confirm-admin-modal-btn');

    var mode = forceMode || (isAdmin() ? 'logout' : 'login');
    if (!modal) return;

    if (errEl) {
      errEl.style.display = 'none';
      errEl.textContent = '';
    }

    if (mode === 'logout') {
      if (titleEl) titleEl.textContent = 'Выход из режима администратора';
      if (descEl) descEl.textContent = 'Режим администратора активен. Завершить сеанс редактирования на этом устройстве?';
      if (loginFieldsEl) loginFieldsEl.style.display = 'none';
      if (confirmBtn) {
        confirmBtn.textContent = 'Выйти';
        confirmBtn.className = 'action-btn danger';
        confirmBtn.style.marginBottom = '0';
      }
    } else {
      if (titleEl) titleEl.textContent = 'Вход администратора';
      if (descEl) descEl.textContent = 'Введите пароль для доступа к редактированию меток и сохранению markers.json.';
      if (loginFieldsEl) loginFieldsEl.style.display = 'block';
      if (passInput) passInput.value = '';
      if (confirmBtn) {
        confirmBtn.textContent = 'Войти';
        confirmBtn.className = 'action-btn';
        confirmBtn.style.marginBottom = '0';
      }
    }

    modal.setAttribute('data-mode', mode);
    modal.classList.add('active');

    if (mode === 'login' && passInput) {
      setTimeout(function () { passInput.focus(); }, 60);
    }
  }

  function closeAdminModal() {
    var modal = document.getElementById('admin-modal');
    if (modal) modal.classList.remove('active');
  }

  window.loginAdmin = function () {
    openAdminModal('login');
  };

  window.logoutAdmin = function () {
    openAdminModal('logout');
  };

  // Вход по параметру в URL (?admin=ПАРОЛЬ или #admin=ПАРОЛЬ) с очисткой строки адреса
  (function checkUrlAdminLogin() {
    try {
      var params = new URLSearchParams(window.location.search);
      var pass = params.get('admin');
      var hadHashAdmin = false;
      if (!pass && window.location.hash) {
        var hashMatch = window.location.hash.match(/admin=([^&]+)/);
        if (hashMatch && hashMatch[1]) {
          pass = decodeURIComponent(hashMatch[1]);
          hadHashAdmin = true;
        }
      }
      if (pass === ADMIN_PASSWORD) {
        try { localStorage.setItem(ADMIN_STORAGE_KEY, pass); } catch (e) {}
        if (params.has('admin') || hadHashAdmin) {
          params.delete('admin');
          var queryStr = params.toString();
          var cleanHash = hadHashAdmin ? '' : window.location.hash;
          var cleanUrl = window.location.pathname + (queryStr ? '?' + queryStr : '') + cleanHash;
          if (window.history && window.history.replaceState) {
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }
      }
    } catch (e) {}
  })();

  // Скрытый вход/выход: 5 быстрых нажатий на .brand-title в шапке сайдбара
  (function bindHeaderAdminTrigger() {
    var clicks = 0;
    var timer = null;
    document.addEventListener('click', function (e) {
      var header = e.target.closest ? e.target.closest('.brand-title') : null;
      if (!header) return;
      clicks += 1;
      clearTimeout(timer);
      timer = setTimeout(function () {
        clicks = 0;
      }, 1200);
      if (clicks >= 5) {
        clicks = 0;
        openAdminModal(isAdmin() ? 'logout' : 'login');
      }
    });
  })();

  // Обработчики кастомного модального окна администратора
  (function bindAdminModalEvents() {
    document.addEventListener('click', function (e) {
      var modal = document.getElementById('admin-modal');
      if (!modal) return;

      if (e.target.id === 'close-admin-modal' || e.target.id === 'cancel-admin-modal-btn' || e.target === modal) {
        closeAdminModal();
        return;
      }

      if (e.target.id === 'confirm-admin-modal-btn') {
        var mode = modal.getAttribute('data-mode') || 'login';
        if (mode === 'logout') {
          clearAdminSession();
          return;
        }

        var passInput = document.getElementById('admin-password-input');
        var errEl = document.getElementById('admin-modal-error');
        var entered = passInput ? passInput.value : '';

        if (entered === ADMIN_PASSWORD) {
          applyAdminSession(entered);
        } else if (errEl) {
          errEl.textContent = 'Неверный пароль';
          errEl.style.display = 'block';
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      var modal = document.getElementById('admin-modal');
      if (!modal || !modal.classList.contains('active')) return;
      if (e.key === 'Escape') {
        closeAdminModal();
      } else if (e.key === 'Enter' && e.target && e.target.id === 'admin-password-input') {
        var btn = document.getElementById('confirm-admin-modal-btn');
        if (btn) btn.click();
      }
    });
  })();

  var map, markerGroup, currentOverlay;
  var markersData = [];
  var markerToDeleteId = null;
  var editingMarkerId = null;
  var lastSelectedMarker = null;

  var selectedCategoryValue = 'loot';
  var selectedSubcategoryValue = 'valuable';
  var selectedIconValue = '';

  var MAP_MODES_CONFIG = {
    farm: [
      { id: 'operation', name: 'Зона операции' },
      { id: 'lockdown', name: 'Зона блокады' },
      { id: 'forbidden', name: 'Запретная зона' }
    ],
    northridge: [
      { id: 'operation', name: 'Зона операции' },
      { id: 'lockdown', name: 'Зона блокады' }
    ],
    default: [
      { id: 'operation', name: 'Зона операции' },
      { id: 'lockdown', name: 'Зона блокады' },
      { id: 'forbidden', name: 'Запретная зона' }
    ]
  };

  var currentMode = 'operation';

  var CATEGORIES_CONFIG = [
    {
      id: 'loot',
      title: 'Лут',
      subcategories: [
        {
          id: 'valuable',
          title: 'Ценный',
          icons: [
		'icon/Сейф.svg',
		'icon/Маленький сейф.webp',
		'icon/Электронный сейф.svg',
		'icon/касса.svg'
	]
        },
        {
          id: 'military',
          title: 'Военный',
          icons: [
		'icon/Военный ПК.svg',
		'icon/Ящик с премиальным оружием.svg',
		'icon/Большой ящик с оружием.svg',
		'icon/Средний ящик с оружием.svg',
		'icon/Деревянный ящик с оружием.svg',
		'icon/Ящик с патронами.svg',
		'icon/Ящик для гранат.svg',
		'icon/Военные припасы.svg',
		'icon/Длинный ящик с оружием.svg',
		'icon/Сброшенный с воздуха контейнер.svg',
		'icon/Военный ящик.png',
		'icon/Ящик с припасами для полевого боя.png'
	]
        },
        {
          id: 'civilian',
          title: 'Гражданский',
          icons: [
		'icon/Средний ящик с припасами.png',
		'icon/Холодильник.png',
		'icon/кейс с документами.svg',
		'icon/Кейс для хранения.svg',
		'icon/Ящики.svg',
		'icon/Офисные ящики.webp',
		'icon/Большой ящик с материалами.png',
		'icon/Чемодан.svg',
		'icon/Спортивная сумка.svg',
		'icon/Проф. ящик с инструментами.svg',
		'icon/Ящик с домашними инструментами.svg',
		'icon/Большой набор инструментов.png',
		'icon/Деловой чемодан.svg',
		'icon/Премиальный кейс.png',
		'icon/Домашний ПК.svg',
		'icon/Большой ящик.png',
		'icon/Брошенный кейс.png',
		'icon/Премиальный чемодан.png'
	]
        },
        {
          id: 'medical',
          title: 'Медицинский',
          icons: [
		'icon/Гуманитарная помощь.png',
		'icon/Медицинский контейнер.svg',
		'icon/Сумка с медикаментами.svg',
		'icon/Домашний набор первой помощи.svg',
		'icon/Большой медицинский ящик.PNG',
		'icon/Сундук с экспериментальным предметом.png'
	]
        },
        {
          id: 'clothes',
          title: 'Одежда',
          icons: [
		'icon/Куртка.svg',
		'icon/Рабочая куртка.svg',
		'icon/Пальто.svg',
		'icon/Хим. костюм.svg'
	]
        }
      ]
    },
    	{ 
	id: 'key',
	title: 'Закрытые комнаты',
	icons: [
		'icon/key.jpeg',
		'icon/Взломать дверь.png',
		'icon/Дверь с кодом.png',
		'icon/Ключ от тайника в районе залива.png',
		'icon/Карта доступа к зоне управления.png'
	] 
	},
    	{ 
	id: 'extract',
	title: 'Точки эвакуации',
	icons: [
		'icon/Эвакуация.svg',
		'icon/Платный выход.svg',
		'icon/Выход с таймером.svg'
	] 
	},
    	{ 
	id: 'spawn',
	title: 'Точки появления',
	icons: [
		'icon/Спавн ЧВК.svg',
		'icon/BossSpawn.svg'
	] 
	},
    {
      id: 'interact',
      title: 'Объекты взаимодействия',
      icons: [
        	'icon/Приёмное устр. для припасов.svg',
        	'icon/Переключатель выхода.png',
        	'icon/Рубильник для входа.jpg',
        	'icon/Военный терминал.png',
        	'icon/Багажник.png',
        	'icon/Модель самолёта.png',
        	'icon/Автомат для самолётиков.png',
        	'icon/Книга с кодами из башни управления.png',
        	'icon/Терминал для ввода пароля.png'
      ]
    },
    { 
	id: 'quest',
	title: 'Задания',
	icons: [
		'icon/Терминал заданий.png'
	] 
	}
  ];

  var MAPS_CONFIG = {
    farm: { title: 'Ферма', image: 'map/farm.png' },
    valley: { title: 'Долина', image: 'map/valley.png' },
    northridge: { title: 'Нортридж', image: 'map/northridge.png' },
    port: { title: 'Порт', image: 'map/port.png' },
    armory: { title: 'Арсенал (Общая)', image: 'map/armory.png' },
    armory_b1: { title: 'Арсенал (Подвал)', image: 'map/armory_b1.png', parent: 'armory' },
    armory_1f: { title: 'Арсенал (1 Этаж)', image: 'map/armory_1f.png', parent: 'armory' },
    armory_2f: { title: 'Арсенал (2 Этаж)', image: 'map/armory_2f.jpg', parent: 'armory' },
    tv: { title: 'ТВ', image: 'map/tv_1f.jpg' },
    tv_1f: { title: 'ТВ (1 Этаж)', image: 'map/tv_1f.jpg', parent: 'tv' },
    tv_2f: { title: 'ТВ (2 Этаж)', image: 'map/tv_2f.jpg', parent: 'tv' },
    bay_area: { title: 'Район залива', image: 'map/Район залива.png' },
    airport: { title: 'Аэропорт (Общая)', image: 'map/Аэропорт.png' },
    airport_1f: { title: 'Аэропорт (1 Этаж)', image: 'map/Аэропорт_1f.png', parent: 'airport' },
    airport_2f: { title: 'Аэропорт (2 Этаж)', image: 'map/Аэропорт_2f.png', parent: 'airport' }
  };

  var currentMapKey = 'farm';
  var currentMapBounds = [[0, 0], [1000, 1000]];

  var activeFilters = new Set();
  CATEGORIES_CONFIG.forEach(function (cat) {
    activeFilters.add(cat.id);
    if (cat.subcategories) {
      cat.subcategories.forEach(function (sub) { activeFilters.add(sub.id); });
    }
  });

  var activeIconFilters = new Set();
  var expandedCategories = new Set();
  var expandedSubcategories = new Set();

  function openCenteredPopup(item) {
    var overlay = document.getElementById('custom-popup-overlay');
    var popupBody = document.getElementById('custom-popup-body');
    if (!overlay || !popupBody) return;

    var title = item.title || 'Точка';
    var desc = item.description || '';
    var imgUrl = item.image || (item.media && !item.media.match(/\.(mp4|webm|ogg|mov)/i) ? item.media : null);
    var videoUrl = item.video || (item.media && item.media.match(/\.(mp4|webm|ogg|mov)/i) ? item.media : null);

    var mediaHtml = '';
    if (imgUrl || videoUrl) {
      mediaHtml += '<div class="popup-media-container">';
      if (imgUrl) mediaHtml += '<img src="' + imgUrl + '" class="modal-media-element wide popup-media" alt="Медиа">';
      if (videoUrl) mediaHtml += '<video src="' + videoUrl + '" controls autoplay muted playsinline class="modal-media-element wide popup-media"></video>';
      mediaHtml += '</div>';
    }

    var adminButtonsHtml = '';
    if (isAdmin()) {
      adminButtonsHtml =
        '<div class="popup-actions-container">' +
        '<button type="button" onclick="editMarker(\'' + item.id + '\')" class="popup-edit-btn">Редактировать</button>' +
        '<button type="button" onclick="deleteMarker(\'' + item.id + '\')" class="popup-delete-btn">Удалить</button>' +
        '</div>';
    }

    popupBody.innerHTML =
      '<div style="font-size: 16px; font-weight: bold; margin-bottom: 8px; color: #fff;">' + title + '</div>' +
      (desc ? '<div style="font-size: 13px; color: #ccc; margin-bottom: 12px; line-height: 1.4;">' + desc + '</div>' : '') +
      mediaHtml +
      adminButtonsHtml;

    overlay.classList.add('active');
  }

  function closeCenteredPopup() {
    var overlay = document.getElementById('custom-popup-overlay');
    var popupBody = document.getElementById('custom-popup-body');
    if (popupBody) {
      var videos = popupBody.querySelectorAll('video');
      videos.forEach(function (v) { v.pause(); v.src = ''; });
    }
    if (overlay) overlay.classList.remove('active');
  }

  function startApp() {
    var mapElement = document.getElementById('map');
    if (!mapElement) return false;

    if (window.myMapInstance) {
      try { window.myMapInstance.remove(); } catch (e) {}
      window.myMapInstance = null;
    }
    if (mapElement._leaflet_id) {
      mapElement._leaflet_id = null;
      mapElement.innerHTML = '';
    }

    map = L.map('map', {
      crs: L.CRS.Simple,
      minZoom: -5,
      maxZoom: 4,
      zoomSnap: 0.1,
      attributionControl: false,
      zoomControl: false,
      maxBoundsViscosity: 1.0
    });
    window.myMapInstance = map;

    markerGroup = L.layerGroup().addTo(map);

    var popupOverlay = document.getElementById('custom-popup-overlay');
    var popupCloseBtn = document.getElementById('custom-popup-close');

    if (popupCloseBtn) popupCloseBtn.onclick = function () { closeCenteredPopup(); };
    if (popupOverlay) popupOverlay.onclick = function (e) { if (e.target.id === 'custom-popup-overlay') closeCenteredPopup(); };

    var sidebar = document.getElementById('sidebar');
    var openBtn = document.getElementById('open-filters-btn');
    var closeBtn = document.getElementById('close-sidebar-btn');
    var desktopOpenBtn = document.getElementById('desktop-open-sidebar-btn');

    function syncDesktopToggle() {
      if (!desktopOpenBtn || !sidebar) return;
      var isDesktop = window.innerWidth >= 900;
      var isCollapsed = sidebar.classList.contains('collapsed');
      desktopOpenBtn.classList.toggle('visible', isDesktop && isCollapsed);
    }

    function openSidebar() {
      if (!sidebar) return;
      sidebar.classList.remove('collapsed');
      sidebar.classList.add('open');
      syncDesktopToggle();
      setTimeout(function () { map.invalidateSize(); }, 300);
    }

    function closeSidebar() {
      if (!sidebar) return;
      sidebar.classList.remove('open');
      if (window.innerWidth >= 900) {
        sidebar.classList.add('collapsed');
      }
      syncDesktopToggle();
      setTimeout(function () { map.invalidateSize(); }, 300);
    }

    if (openBtn && sidebar) openBtn.onclick = openSidebar;
    if (desktopOpenBtn && sidebar) desktopOpenBtn.onclick = openSidebar;
    if (closeBtn && sidebar) closeBtn.onclick = closeSidebar;

    window.addEventListener('resize', syncDesktopToggle);
    syncDesktopToggle();

    function renderModeSelector(mapId) {
      var container = document.getElementById('mode-selector');
      if (!container) return;

      var modes = MAP_MODES_CONFIG[mapId] || MAP_MODES_CONFIG.default;
      var exists = modes.some(function (m) { return m.id === currentMode; });
      if (!exists) currentMode = 'operation';

      container.innerHTML = modes.map(function (mode) {
        return '<button type="button" class="mode-btn ' + (mode.id === currentMode ? 'active' : '') + '" data-mode="' + mode.id + '">' +
          mode.name +
          '</button>';
      }).join('');

      container.querySelectorAll('.mode-btn').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          container.querySelectorAll('.mode-btn').forEach(function (b) { b.classList.remove('active'); });
          e.target.classList.add('active');
          currentMode = e.target.getAttribute('data-mode');
          renderMarkers();
        });
      });
    }

    function renderModeCheckboxes(mapId, selectedModes) {
      var container = document.getElementById('marker-modes-container');
      if (!container) return;

      var modes = MAP_MODES_CONFIG[mapId] || MAP_MODES_CONFIG.default;
      var defaults = selectedModes || modes.map(function (m) { return m.id; });

      container.innerHTML = modes.map(function (m) {
        var isChecked = defaults.indexOf(m.id) !== -1 ? 'checked' : '';
        return '<label class="mode-checkbox-item">' +
          '<input type="checkbox" value="' + m.id + '" ' + isChecked + '>' +
          m.name +
          '</label>';
      }).join('');
    }

    function loadMap(mapKey, onLoadedCallback) {
      var mapConfig = MAPS_CONFIG[mapKey];
      if (!mapConfig) return;

      currentMapKey = mapKey;
      lastSelectedMarker = null;

      var img = new Image();
      img.onload = function () {
        var realHeight = this.naturalHeight;
        var realWidth = this.naturalWidth;
        currentMapBounds = [[0, 0], [realHeight, realWidth]];

        if (currentOverlay) map.removeLayer(currentOverlay);

        currentOverlay = L.imageOverlay(mapConfig.image, currentMapBounds).addTo(map);
        map.setMaxBounds(currentMapBounds);
        map.fitBounds(currentMapBounds);

        var parentMap = mapConfig.parent || mapKey;

        document.querySelectorAll('.map-card').forEach(function (card) {
          if (card.getAttribute('data-map') === parentMap) card.classList.add('active');
          else card.classList.remove('active');
        });

        var armoryFloorMenu = document.getElementById('armory-floors');
        var telecenterFloorMenu = document.getElementById('telecenter-floors');
        var airportFloorMenu = document.getElementById('airport-floors');

        if (armoryFloorMenu) armoryFloorMenu.style.display = 'none';
        if (telecenterFloorMenu) telecenterFloorMenu.style.display = 'none';
        if (airportFloorMenu) airportFloorMenu.style.display = 'none';

        if (parentMap === 'armory' && armoryFloorMenu) {
          armoryFloorMenu.style.display = 'flex';
        } else if (parentMap === 'tv' && telecenterFloorMenu) {
          telecenterFloorMenu.style.display = 'flex';
        } else if (parentMap === 'airport' && airportFloorMenu) {
          airportFloorMenu.style.display = 'flex';
        }

        document.querySelectorAll('.floor-btn').forEach(function (btn) {
          if (btn.getAttribute('data-map') === mapKey) btn.classList.add('active');
          else btn.classList.remove('active');
        });

        renderModeSelector(currentMapKey);
        renderModeCheckboxes(currentMapKey);
        renderMarkers();

        if (typeof onLoadedCallback === 'function') onLoadedCallback();
      };

      img.onerror = function () {
        alert('Ошибка: Не удалось загрузить файл карты "' + mapConfig.image + '".');
      };

      img.src = mapConfig.image;
    }

    document.querySelectorAll('.map-card').forEach(function (card) {
      card.onclick = function () { loadMap(this.getAttribute('data-map')); };
    });

    document.addEventListener('click', function (e) {
      var floorBtn = e.target.closest('.floor-btn');
      if (floorBtn) {
        var targetMap = floorBtn.getAttribute('data-map');
        if (targetMap) loadMap(targetMap);
      }
    });

    var categoryTree = document.getElementById('category-tree');
    var filterSearch = document.getElementById('filter-search');
    var resetIconFiltersBtn = document.getElementById('reset-icon-filters-btn');

    if (resetIconFiltersBtn) {
      resetIconFiltersBtn.onclick = function () {
        activeIconFilters.clear();
        renderCategoryTree();
        renderMarkers();
      };
    }

    var addMarkerSection = document.getElementById('add-marker-section');
    var toggleAddMarkerBtn = document.getElementById('toggle-add-marker');
    var addMarkerArrow = document.getElementById('add-marker-arrow');

    var markerTitleInput = document.getElementById('marker-title');
    var markerCoordsInput = document.getElementById('marker-coords');
    var markerDescInput = document.getElementById('marker-desc');
    var markerImageFileInput = document.getElementById('marker-image-file');
    var markerVideoFileInput = document.getElementById('marker-video-file');
    var imageFileLabelText = document.getElementById('image-file-label-text');
    var videoFileLabelText = document.getElementById('video-file-label-text');
    var markerMediaInput = document.getElementById('marker-media');
    var addMarkerBtn = document.getElementById('add-marker-btn');
    var cancelEditBtn = document.getElementById('cancel-edit-btn');
    var saveJsonBtn = document.getElementById('save-json-btn');

    var confirmModal = document.getElementById('confirm-modal');
    var cancelDeleteBtn = document.getElementById('cancel-delete-btn');
    var confirmDeleteBtn = document.getElementById('confirm-delete-btn');

    if (toggleAddMarkerBtn) {
      toggleAddMarkerBtn.onclick = function () {
        var isOpen = addMarkerSection.classList.toggle('open');
        if (addMarkerArrow) addMarkerArrow.style.transform = isOpen ? 'rotate(90deg)' : 'rotate(0deg)';
      };
    }

    if (markerImageFileInput) {
      markerImageFileInput.onchange = function () {
        if (this.files && this.files[0]) imageFileLabelText.textContent = '🖼️ Выбрано: ' + this.files[0].name;
        else imageFileLabelText.textContent = '🖼️ Загрузить изображение';
      };
    }

    if (markerVideoFileInput) {
      markerVideoFileInput.onchange = function () {
        if (this.files && this.files[0]) videoFileLabelText.textContent = '🎥 Выбрано: ' + this.files[0].name;
        else videoFileLabelText.textContent = '🎥 Загрузить видео';
      };
    }

    function setupCustomSelect(boxId, selectedId, optionsId, onSelect) {
      var box = document.getElementById(boxId);
      var selected = document.getElementById(selectedId);
      var options = document.getElementById(optionsId);
      if (!box || !selected || !options) return;

      selected.onclick = function (e) {
        e.stopPropagation();
        var wasOpen = box.classList.contains('open');
        document.querySelectorAll('.custom-select-box').forEach(function (b) { b.classList.remove('open'); });
        if (!wasOpen) box.classList.add('open');
      };

      options.onclick = function (e) {
        var opt = e.target.closest('.custom-option');
        if (!opt) return;
        e.stopPropagation();
        var val = opt.getAttribute('data-value');
        selected.textContent = opt.textContent;
        box.classList.remove('open');
        options.querySelectorAll('.custom-option').forEach(function (o) { o.classList.remove('selected'); });
        opt.classList.add('selected');
        if (onSelect) onSelect(val, opt.textContent);
      };
    }

    function updateIconSelectOptions() {
      var box = document.getElementById('icon-select');
      var selected = document.getElementById('icon-selected');
      var container = document.getElementById('icon-options');
      if (!box || !selected || !container) return;

      container.innerHTML = '';
      var allowedIcons = [];
      CATEGORIES_CONFIG.forEach(function (cat) {
        if (cat.id === selectedCategoryValue) {
          if (cat.subcategories && selectedSubcategoryValue) {
            cat.subcategories.forEach(function (sub) {
              if (sub.id === selectedSubcategoryValue && sub.icons) allowedIcons = sub.icons;
            });
          } else if (cat.icons) allowedIcons = cat.icons;
        }
      });

      if (!selectedIconValue || !allowedIcons.includes(selectedIconValue)) {
        selectedIconValue = '';
        selected.innerHTML = '<span>Без иконки</span>';
      }

      var noneItem = document.createElement('div');
      noneItem.className = 'icon-option-item ' + (selectedIconValue === '' ? 'selected' : '');
      noneItem.innerHTML = '<span>Без иконки</span>';
      noneItem.onclick = function (e) {
        e.stopPropagation();
        selected.innerHTML = '<span>Без иконки</span>';
        selectedIconValue = '';
        box.classList.remove('open');
        container.querySelectorAll('.icon-option-item').forEach(function (i) { i.classList.remove('selected'); });
        noneItem.classList.add('selected');
      };
      container.appendChild(noneItem);

      allowedIcons.forEach(function (iconPath) {
        var item = document.createElement('div');
        item.className = 'icon-option-item ' + (selectedIconValue === iconPath ? 'selected' : '');
        var fileName = iconPath.split('/').pop();
        var cleanName = fileName.replace(/\.[^/.]+$/, '');
        item.innerHTML = '<img src="' + iconPath + '" alt="' + fileName + '"><span>' + cleanName + '</span>';

        item.onclick = function (e) {
          e.stopPropagation();
          selected.innerHTML = '<img src="' + iconPath + '" alt="' + fileName + '"><span>' + cleanName + '</span>';
          selectedIconValue = iconPath;
          box.classList.remove('open');
          container.querySelectorAll('.icon-option-item').forEach(function (i) { i.classList.remove('selected'); });
          item.classList.add('selected');

          if (markerTitleInput) {
            markerTitleInput.value = cleanName;
          }
        };

        container.appendChild(item);
      });
    }

    function setupIconSelectDropdown() {
      var box = document.getElementById('icon-select');
      var selected = document.getElementById('icon-selected');
      if (!box || !selected) return;
      box.classList.remove('open');

      selected.onclick = function (e) {
        e.stopPropagation();
        var wasOpen = box.classList.contains('open');
        document.querySelectorAll('.custom-select-box').forEach(function (b) { b.classList.remove('open'); });
        if (!wasOpen) box.classList.add('open');
      };
    }

    document.onclick = function () {
      document.querySelectorAll('.custom-select-box').forEach(function (b) { b.classList.remove('open'); });
    };

    function updateSubcategoriesDropdown(categoryVal) {
      var subBox = document.getElementById('subcategory-select');
      var subOptionsContainer = document.getElementById('subcategory-options');
      var subSelected = document.getElementById('subcategory-selected');
      if (!subBox || !subOptionsContainer || !subSelected) return;

      subOptionsContainer.innerHTML = '';
      var targetCat = CATEGORIES_CONFIG.find(function (c) { return c.id === categoryVal; });

      if (targetCat && targetCat.subcategories && targetCat.subcategories.length > 0) {
        subBox.style.display = 'block';
        targetCat.subcategories.forEach(function (sub, idx) {
          var opt = document.createElement('div');
          opt.className = 'custom-option' + (idx === 0 ? ' selected' : '');
          opt.setAttribute('data-value', sub.id);
          opt.textContent = sub.title;
          subOptionsContainer.appendChild(opt);
        });
        selectedSubcategoryValue = targetCat.subcategories[0].id;
        subSelected.textContent = targetCat.subcategories[0].title;
      } else {
        subBox.style.display = 'none';
        selectedSubcategoryValue = '';
        subSelected.textContent = 'Подкатегория (не выбрана)';
      }
      updateIconSelectOptions();
    }

    setupCustomSelect('category-select', 'category-selected', 'category-options', function (val) {
      selectedCategoryValue = val;
      updateSubcategoriesDropdown(val);
    });

    setupCustomSelect('subcategory-select', 'subcategory-selected', 'subcategory-options', function (val) {
      selectedSubcategoryValue = val;
      updateIconSelectOptions();
    });

    setupIconSelectDropdown();
    updateSubcategoriesDropdown('loot');

    function setDropdownCategory(catId) {
      selectedCategoryValue = catId;
      var catObj = CATEGORIES_CONFIG.find(function (c) { return c.id === catId; });
      var catSelected = document.getElementById('category-selected');
      if (catSelected) catSelected.textContent = catObj ? catObj.title : 'Лут';
      updateSubcategoriesDropdown(catId);
    }

    function setDropdownSubcategory(subId) {
      selectedSubcategoryValue = subId;
      var targetCat = CATEGORIES_CONFIG.find(function (c) { return c.id === selectedCategoryValue; });
      var subTitle = 'Подкатегория (не выбрана)';
      if (targetCat && targetCat.subcategories) {
        var subObj = targetCat.subcategories.find(function (s) { return s.id === subId; });
        if (subObj) subTitle = subObj.title;
      }
      var subSelected = document.getElementById('subcategory-selected');
      if (subSelected) subSelected.textContent = subTitle;
      updateIconSelectOptions();
    }

    function setDropdownIcon(iconPath) {
      selectedIconValue = iconPath || '';
      var iconSelected = document.getElementById('icon-selected');
      if (iconSelected) {
        if (iconPath) {
          var fileName = iconPath.split('/').pop();
          var cleanName = fileName.replace(/\.[^/.]+$/, '');
          iconSelected.innerHTML = '<img src="' + iconPath + '" alt="' + fileName + '"><span>' + cleanName + '</span>';
        } else {
          iconSelected.innerHTML = '<span>Без иконки</span>';
        }
      }
    }

    function resetForm() {
      editingMarkerId = null;
      if (addMarkerBtn) addMarkerBtn.textContent = 'Добавить на карту';
      if (cancelEditBtn) cancelEditBtn.style.display = 'none';

      if (markerTitleInput) markerTitleInput.value = '';
      if (markerCoordsInput) markerCoordsInput.value = '';
      if (markerDescInput) markerDescInput.value = '';
      if (markerMediaInput) markerMediaInput.value = '';

      if (markerImageFileInput) markerImageFileInput.value = '';
      if (markerVideoFileInput) markerVideoFileInput.value = '';
      if (imageFileLabelText) imageFileLabelText.textContent = '🖼️ Загрузить изображение';
      if (videoFileLabelText) videoFileLabelText.textContent = '🎥 Загрузить видео';

      setDropdownCategory('loot');
      setDropdownSubcategory('valuable');
      setDropdownIcon('');
      renderModeCheckboxes(currentMapKey);
    }

    if (cancelEditBtn) {
      cancelEditBtn.onclick = resetForm;
    }

    window.editMarker = function (id) {
      if (!isAdmin()) {
        openAdminModal('login');
        return;
      }
      var item = markersData.find(function (m) { return m.id === id; });
      if (!item) return;

      editingMarkerId = id;
      closeCenteredPopup();

      openSidebar();
      if (addMarkerSection) addMarkerSection.classList.add('open');
      if (addMarkerArrow) addMarkerArrow.style.transform = 'rotate(90deg)';

      if (markerTitleInput) markerTitleInput.value = item.title || '';
      if (markerCoordsInput) markerCoordsInput.value = item.coords ? JSON.stringify(item.coords) : '';
      if (markerDescInput) markerDescInput.value = item.description || '';
      if (markerMediaInput) markerMediaInput.value = item.media || '';

      setDropdownCategory(item.category || 'loot');
      if (item.subcategory) setDropdownSubcategory(item.subcategory);
      setDropdownIcon(item.icon || '');

      var targetMap = item.map || currentMapKey;
      if (targetMap !== currentMapKey) {
        loadMap(targetMap, function () {
          renderModeCheckboxes(targetMap, item.modes);
        });
      } else {
        renderModeCheckboxes(targetMap, item.modes);
      }

      if (addMarkerBtn) addMarkerBtn.textContent = 'Сохранить изменения';
      if (cancelEditBtn) cancelEditBtn.style.display = 'block';
    };

    function getMarkerCount(catId) {
      return markersData.filter(function (m) {
        var mTargetMap = m.map || 'farm';
        return mTargetMap === currentMapKey && (m.category === catId || m.subcategory === catId);
      }).length;
    }

    function renderCategoryTree() {
      if (!categoryTree) return;
      categoryTree.innerHTML = '';

      if (resetIconFiltersBtn) {
        resetIconFiltersBtn.style.display = activeIconFilters.size > 0 ? 'block' : 'none';
      }

      CATEGORIES_CONFIG.forEach(function (cat) {
        var catCount = getMarkerCount(cat.id);
        var isCatActive = activeFilters.has(cat.id);
        var isExpanded = expandedCategories.has(cat.id);

        var catCard = document.createElement('div');
        catCard.className = 'cat-card ' + (isCatActive ? '' : 'disabled');
        catCard.innerHTML =
          '<div class="cat-left">' +
          '<span class="eye-icon">' + (isCatActive ? '👁️' : '🙈') + '</span>' +
          '<span class="cat-title">' + cat.title + '</span>' +
          '</div>' +
          '<div class="cat-right">' +
          '<span class="cat-count">' + catCount + '</span>' +
          ((cat.subcategories || (cat.icons && cat.icons.length > 0)) ? '<span class="chevron">' + (isExpanded ? '˅' : '›') + '</span>' : '') +
          '</div>';

        var eyeBtn = catCard.querySelector('.eye-icon');
        eyeBtn.onclick = function (e) {
          e.stopPropagation();
          if (isCatActive) {
            activeFilters.delete(cat.id);
            if (cat.subcategories) cat.subcategories.forEach(function (s) { activeFilters.delete(s.id); });
          } else {
            activeFilters.add(cat.id);
            if (cat.subcategories) cat.subcategories.forEach(function (s) { activeFilters.add(s.id); });
          }
          renderCategoryTree();
          renderMarkers();
        };

        if (cat.subcategories || (cat.icons && cat.icons.length > 0)) {
          catCard.onclick = function () {
            if (isExpanded) expandedCategories.delete(cat.id);
            else expandedCategories.add(cat.id);
            renderCategoryTree();
          };
        }

        categoryTree.appendChild(catCard);

        if (isExpanded) {
          if (cat.subcategories) {
            var subContainer = document.createElement('div');
            subContainer.className = 'sub-tree-container';

            cat.subcategories.forEach(function (sub) {
              var subCount = getMarkerCount(sub.id);
              var isSubActive = activeFilters.has(sub.id);
              var isSubExpanded = expandedSubcategories.has(sub.id);

              var subCard = document.createElement('div');
              subCard.className = 'subcat-wrapper';

              var subHeader = document.createElement('div');
              subHeader.className = 'cat-card ' + (isSubActive ? '' : 'disabled');
              subHeader.innerHTML =
                '<div class="cat-left">' +
                '<span class="eye-icon">' + (isSubActive ? '👁️' : '🙈') + '</span>' +
                '<span class="cat-title">' + sub.title + '</span>' +
                '</div>' +
                '<div class="cat-right">' +
                '<span class="cat-count">' + subCount + '</span>' +
                (sub.icons && sub.icons.length > 0 ? '<span class="chevron">' + (isSubExpanded ? '˅' : '›') + '</span>' : '') +
                '</div>';

              var subEyeBtn = subHeader.querySelector('.eye-icon');
              subEyeBtn.onclick = function (e) {
                e.stopPropagation();
                if (isSubActive) activeFilters.delete(sub.id);
                else activeFilters.add(sub.id);
                renderCategoryTree();
                renderMarkers();
              };

              if (sub.icons && sub.icons.length > 0) {
                subHeader.onclick = function () {
                  if (isSubExpanded) expandedSubcategories.delete(sub.id);
                  else expandedSubcategories.add(sub.id);
                  renderCategoryTree();
                };
              }

              subCard.appendChild(subHeader);

              if (sub.icons && sub.icons.length > 0 && isSubExpanded) {
                var iconsGrid = document.createElement('div');
                iconsGrid.className = 'category-icons-grid';

                sub.icons.forEach(function (iconPath) {
                  var isIconActive = activeIconFilters.size === 0 || activeIconFilters.has(iconPath);
                  var iconCell = document.createElement('div');
                  iconCell.className = 'category-icon-cell ' + (isIconActive ? '' : 'inactive');
                  iconCell.innerHTML = '<img src="' + iconPath + '" alt="icon">';

                  iconCell.onclick = function (e) {
                    e.stopPropagation();
                    if (activeIconFilters.has(iconPath)) activeIconFilters.delete(iconPath);
                    else activeIconFilters.add(iconPath);
                    renderCategoryTree();
                    renderMarkers();
                  };

                  iconsGrid.appendChild(iconCell);
                });

                subCard.appendChild(iconsGrid);
              }

              subContainer.appendChild(subCard);
            });

            categoryTree.appendChild(subContainer);
          } else if (cat.icons && cat.icons.length > 0) {
            var directIconsGrid = document.createElement('div');
            directIconsGrid.className = 'category-icons-grid';
            directIconsGrid.style.marginLeft = '10px';
            directIconsGrid.style.marginBottom = '8px';

            cat.icons.forEach(function (iconPath) {
              var isIconActive = activeIconFilters.size === 0 || activeIconFilters.has(iconPath);
              var iconCell = document.createElement('div');
              iconCell.className = 'category-icon-cell ' + (isIconActive ? '' : 'inactive');
              iconCell.innerHTML = '<img src="' + iconPath + '" alt="icon">';

              iconCell.onclick = function (e) {
                e.stopPropagation();
                if (activeIconFilters.has(iconPath)) activeIconFilters.delete(iconPath);
                else activeIconFilters.add(iconPath);
                renderCategoryTree();
                renderMarkers();
              };

              directIconsGrid.appendChild(iconCell);
            });

            categoryTree.appendChild(directIconsGrid);
          }
        }
      });
    }

    function renderMarkers() {
      if (!markerGroup) return;
      markerGroup.clearLayers();
      lastSelectedMarker = null;
      if (!Array.isArray(markersData)) return;

      var searchQuery = filterSearch ? filterSearch.value.toLowerCase().trim() : '';

      markersData.forEach(function (item) {
        var itemMap = item.map || 'farm';
        if (itemMap !== currentMapKey) return;

        if (item.modes && Array.isArray(item.modes) && item.modes.length > 0) {
          if (item.modes.indexOf(currentMode) === -1) return;
        }

        var isVisibleCat = activeFilters.has(item.category) || activeFilters.has(item.subcategory);
        if (!isVisibleCat) return;

        if (activeIconFilters.size > 0 && item.icon && !activeIconFilters.has(item.icon)) {
          return;
        }

        if (searchQuery && item.title && !item.title.toLowerCase().includes(searchQuery)) {
          return;
        }

        var markerOptions = {};
        if (item.icon) {
          var isFilteredByIcon = activeIconFilters.size > 0 && activeIconFilters.has(item.icon);
          var categoryClass = item.category ? 'glow-' + item.category : 'glow-loot';

          markerOptions.icon = L.icon({
            iconUrl: item.icon,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            popupAnchor: [0, -14],
            className: isFilteredByIcon ? categoryClass : ''
          });
        }

        var marker = L.marker(item.coords, markerOptions);

        marker.on('click', function (e) {
          if (e && e.originalEvent) {
            e.originalEvent.stopPropagation();
          }

          if (lastSelectedMarker && lastSelectedMarker._icon) {
            ['glow-loot', 'glow-key', 'glow-extract', 'glow-spawn', 'glow-interact', 'glow-quest'].forEach(function (cls) {
              lastSelectedMarker._icon.classList.remove(cls);
            });
          }

          if (marker._icon) {
            var categoryClass = item.category ? 'glow-' + item.category : 'glow-loot';
            marker._icon.classList.add(categoryClass);
            lastSelectedMarker = marker;
          }

          openCenteredPopup(item);
        });

        markerGroup.addLayer(marker);
      });
    }

    window.deleteMarker = function (id) {
      if (!isAdmin()) {
        openAdminModal('login');
        return;
      }
      markerToDeleteId = id;
      closeCenteredPopup();
      if (confirmModal) confirmModal.classList.add('active');
    };

    if (cancelDeleteBtn) {
      cancelDeleteBtn.onclick = function () {
        markerToDeleteId = null;
        if (confirmModal) confirmModal.classList.remove('active');
      };
    }

    if (confirmDeleteBtn) {
      confirmDeleteBtn.onclick = function () {
        if (!markerToDeleteId) return;
        markersData = markersData.filter(function (m) { return m.id !== markerToDeleteId; });
        markerToDeleteId = null;
        if (confirmModal) confirmModal.classList.remove('active');
        renderCategoryTree();
        renderMarkers();
      };
    }

    map.on('click', function (e) {
      if (lastSelectedMarker && lastSelectedMarker._icon) {
        ['glow-loot', 'glow-key', 'glow-extract', 'glow-spawn', 'glow-interact', 'glow-quest'].forEach(function (cls) {
          lastSelectedMarker._icon.classList.remove(cls);
        });
        lastSelectedMarker = null;
      }

      var lat = e.latlng.lat;
      var lng = e.latlng.lng;
      var maxH = currentMapBounds[1][0];
      var maxW = currentMapBounds[1][1];

      if (lat >= 0 && lat <= maxH && lng >= 0 && lng <= maxW) {
        var rLat = Math.round(lat * 10) / 10;
        var rLng = Math.round(lng * 10) / 10;
        if (markerCoordsInput) markerCoordsInput.value = '[' + rLat + ', ' + rLng + ']';
      } else {
        if (markerCoordsInput) markerCoordsInput.value = '';
      }
    });

    if (addMarkerBtn) {
      addMarkerBtn.onclick = function () {
        if (!isAdmin()) {
          openAdminModal('login');
          return;
        }
        if (!markerCoordsInput || !markerCoordsInput.value) {
          alert('Сначала кликните по карте, чтобы получить координаты!');
          return;
        }

        try {
          var coords = JSON.parse(markerCoordsInput.value);
          var lat = coords[0];
          var lng = coords[1];
          var maxH = currentMapBounds[1][0];
          var maxW = currentMapBounds[1][1];

          if (lat < 0 || lat > maxH || lng < 0 || lng > maxW) {
            alert('Нельзя ставить метку за пределами карты!');
            return;
          }

          var imageFile = markerImageFileInput && markerImageFileInput.files ? markerImageFileInput.files[0] : null;
          var videoFile = markerVideoFileInput && markerVideoFileInput.files ? markerVideoFileInput.files[0] : null;
          var mediaText = markerMediaInput ? markerMediaInput.value.trim() : '';

          var checkedModes = [];
          document.querySelectorAll('#marker-modes-container input[type="checkbox"]:checked').forEach(function (cb) {
            checkedModes.push(cb.value);
          });

          function finishSave(imgSrc, vidSrc) {
            var titleVal = (markerTitleInput && markerTitleInput.value.trim()) || 'Новая метка';
            var descVal = (markerDescInput && markerDescInput.value.trim()) || '';

            if (editingMarkerId) {
              var idx = markersData.findIndex(function (m) { return m.id === editingMarkerId; });
              if (idx !== -1) {
                var old = markersData[idx];
                markersData[idx] = {
                  id: old.id,
                  map: old.map || currentMapKey,
                  createdBy: old.createdBy,
                  category: selectedCategoryValue,
                  subcategory: selectedSubcategoryValue || null,
                  title: titleVal,
                  coords: coords,
                  icon: selectedIconValue || null,
                  modes: checkedModes,
                  image: imgSrc !== undefined ? imgSrc : old.image,
                  video: vidSrc !== undefined ? vidSrc : old.video,
                  media: mediaText,
                  description: descVal
                };
              }
            } else {
              markersData.push({
                id: 'mark_' + Date.now(),
                map: currentMapKey,
                createdBy: 'admin',
                category: selectedCategoryValue,
                subcategory: selectedSubcategoryValue || null,
                title: titleVal,
                coords: coords,
                icon: selectedIconValue || null,
                modes: checkedModes,
                image: imgSrc || null,
                video: vidSrc || null,
                media: mediaText,
                description: descVal
              });
            }

            renderCategoryTree();
            renderMarkers();
            resetForm();
          }

          if (imageFile) {
            var r1 = new FileReader();
            r1.onload = function (ev) {
              if (videoFile) {
                var r2 = new FileReader();
                r2.onload = function (ev2) { finishSave(ev.target.result, ev2.target.result); };
                r2.readAsDataURL(videoFile);
              } else {
                finishSave(ev.target.result, undefined);
              }
            };
            r1.readAsDataURL(imageFile);
          } else if (videoFile) {
            var r3 = new FileReader();
            r3.onload = function (ev3) { finishSave(undefined, ev3.target.result); };
            r3.readAsDataURL(videoFile);
          } else {
            finishSave(undefined, undefined);
          }
        } catch (err) {
          alert('Ошибка при обработке метки');
        }
      };
    }

    if (saveJsonBtn) {
      saveJsonBtn.onclick = function () {
        if (!isAdmin()) {
          openAdminModal('login');
          return;
        }
        var dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(markersData, null, 2));
        var downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute('href', dataStr);
        downloadAnchor.setAttribute('download', 'markers.json');
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
      };
    }

    function fetchMarkers() {
      fetch('markers.json')
        .then(function (r) { return r.json(); })
        .then(function (data) {
          markersData = Array.isArray(data) ? data : [];
          renderCategoryTree();
          renderMarkers();
        })
        .catch(function () {
          markersData = [];
          renderCategoryTree();
          renderMarkers();
        });
    }

    if (filterSearch) {
      filterSearch.oninput = function () {
        renderMarkers();
      };
    }

    loadMap('farm');
    renderCategoryTree();
    fetchMarkers();
    return true;
  }

  function init() {
    if (!startApp()) {
      window.addEventListener('DOMContentLoaded', startApp);
      window.addEventListener('load', startApp);
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(init, 0);
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();