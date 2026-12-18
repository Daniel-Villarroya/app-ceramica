//---------------TECLADO Y PANTALLA (iOS)----------------//
// En iOS, al abrir el teclado la página se desplaza y al cerrarlo a veces no vuelve a su sitio.
// - Las ventanas flotantes se ajustan a la zona visible (--app-height / --app-top).
// - Al cerrar el teclado se devuelve la página a su posición.
const docRoot = document.documentElement;

function syncViewport() {
  const vv = window.visualViewport;
  docRoot.style.setProperty('--app-height', (vv ? vv.height : window.innerHeight) + 'px');
  docRoot.style.setProperty('--app-top', (vv ? vv.offsetTop : 0) + 'px');
}

function isTypingElement(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}

function resetPageScroll() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

syncViewport();
window.addEventListener('resize', syncViewport);

if (window.visualViewport) {
  window.visualViewport.addEventListener('scroll', syncViewport);
  window.visualViewport.addEventListener('resize', () => {
    syncViewport();
    // Teclado cerrado (la zona visible vuelve a ser toda la pantalla)
    if (window.visualViewport.height >= window.innerHeight - 1) resetPageScroll();
  });
}

document.addEventListener('focusout', (e) => {
  if (!isTypingElement(e.target)) return;
  [100, 400].forEach(delay => setTimeout(() => {
    if (!isTypingElement(document.activeElement)) {
      resetPageScroll();
      syncViewport();
    }
  }, delay));
});

const buttons = document.querySelectorAll('.options_button');
const close_product_creator = document.getElementById('close_creator');
const close_view = document.getElementById('close_view');
const close_close_view = document.getElementById('close_close_view');
const selection_circle = document.getElementById('options_circle');
const swipe_container = document.getElementById('swipe_container');

const product_creator = document.getElementById('product_creator');
let isClicked = false;

//---------------NAVEGACIÓN----------------//
// Orden de las páginas del carrusel (el + del centro no es una página, abre el creador)
const PAGE_BUTTONS = ['home_button', 'chats_button', 'stats_button', 'user_button'];
const USER_PAGE = 3;

if (buttons.length > 0) {
  selection_circle.style.width = `${buttons[0].getBoundingClientRect().width}px`;
  selection_circle.style.transform = `translateX(${buttons[0].getBoundingClientRect().left - selection_circle.parentElement.getBoundingClientRect().left - 5}px)`;
}

function positionCircleOn(button) {
  const rectBoton = button.getBoundingClientRect();
  const rectPadre = selection_circle.parentElement.getBoundingClientRect();
  selection_circle.style.transform = `translateX(${rectBoton.left - rectPadre.left - 5}px)`;
  selection_circle.style.width = `${rectBoton.width}px`;
}

function currentPageIndex() {
  const index = Math.round(swipe_container.scrollLeft / window.innerWidth);
  return Math.min(Math.max(index, 0), PAGE_BUTTONS.length - 1);
}

function moveCircleToCurrentPage() {
  positionCircleOn(document.getElementById(PAGE_BUTTONS[currentPageIndex()]));
}

function goToPage(index) {
  isClicked = true;
  positionCircleOn(document.getElementById(PAGE_BUTTONS[index]));
  swipe_container.scrollTo({ left: index * window.innerWidth, behavior: 'auto' });

  setTimeout(() => {
    isClicked = false;
  }, 600);
}

buttons.forEach(button => {
  button.addEventListener('click', () => {
    if (button.id === 'add_product') {
      // Sin sesión de administrador no se puede crear: te lleva a la pestaña de usuario
      if (!currentAdminUser) {
        goToPage(USER_PAGE);
        return;
      }
      isClicked = true;
      positionCircleOn(button);
      openCreator(null);
      setTimeout(() => {
        isClicked = false;
      }, 400);
      return;
    }

    goToPage(PAGE_BUTTONS.indexOf(button.id));

    // Al entrar en Estadísticas se recargan los datos para verlos al día
    if (button.id === 'stats_button') loadStats();
  });
});

moveCircleToCurrentPage();

swipe_container.addEventListener('scroll', () => {
  if (isClicked) return;
  moveCircleToCurrentPage();
});

//---------------USUARIO: INICIO DE SESIÓN (SUPABASE)----------------//
let currentAdminUser = null;   // usuario administrador con sesión iniciada (o null)
let currentProfile = null;     // su fila de la tabla users: { user_name, email, admin }

const supabaseReady = typeof db !== 'undefined';

const login_form = document.getElementById('login_form');
const login_email = document.getElementById('login_email');
const login_password = document.getElementById('login_password');
const login_error = document.getElementById('login_error');
const login_submit = document.getElementById('login_submit');
const account_card = document.getElementById('account_card');
const account_initial = document.getElementById('account_initial');
const account_name = document.getElementById('account_name');
const account_email = document.getElementById('account_email');
const logout_button = document.getElementById('logout_button');

const login_notice = document.getElementById('login_notice');
const register_form = document.getElementById('register_form');
const reg_name = document.getElementById('reg_name');
const reg_email = document.getElementById('reg_email');
const reg_password = document.getElementById('reg_password');
const reg_password2 = document.getElementById('reg_password2');
const reg_error = document.getElementById('reg_error');
const register_submit = document.getElementById('register_submit');
const show_register = document.getElementById('show_register');
const show_login = document.getElementById('show_login');

let authMode = 'login';           // 'login' | 'register'
let suppressAuthEvents = false;   // true mientras se crea una cuenta

// Muestra el formulario que toque: login, registro o la cuenta ya iniciada
function renderAuthForms() {
  const loggedOut = !currentAdminUser;
  login_form.hidden = !(loggedOut && authMode === 'login');
  register_form.hidden = !(loggedOut && authMode === 'register');
  account_card.hidden = loggedOut;
}

function setAuthMode(mode) {
  authMode = mode;
  login_error.textContent = '';
  reg_error.textContent = '';
  renderAuthForms();
}

show_register.addEventListener('click', () => {
  login_notice.textContent = '';
  setAuthMode('register');
});
show_login.addEventListener('click', () => setAuthMode('login'));

function friendlySignUpError(error) {
  const msg = ((error && error.message) || '').toLowerCase();
  if (msg.includes('already registered') || msg.includes('already been registered')) return 'Ya existe una cuenta con ese correo.';
  if (msg.includes('invalid') && msg.includes('email')) return 'El correo no es válido.';
  if (msg.includes('password')) return 'La contraseña es demasiado corta o débil.';
  if (msg.includes('rate limit') || msg.includes('too many')) return 'Demasiados intentos. Espera un poco y vuelve a probar.';
  if (msg.includes('signups not allowed') || msg.includes('signup is disabled')) return 'El registro está desactivado en Supabase.';
  if (msg.includes('fetch') || msg.includes('network')) return 'No hay conexión con el servidor.';
  return 'No se pudo crear la cuenta. Inténtalo de nuevo.';
}

function friendlyAuthError(error) {
  const msg = ((error && error.message) || '').toLowerCase();
  if (msg.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
  if (msg.includes('email not confirmed')) return 'Debes confirmar tu correo antes de entrar.';
  if (msg.includes('fetch') || msg.includes('network')) return 'No hay conexión con el servidor.';
  return 'No se pudo iniciar sesión. Inténtalo de nuevo.';
}

function showProductsMessage(text) {
  product_grid.innerHTML = '';
  const message = document.createElement('p');
  message.className = 'empty_text';
  message.textContent = text;
  product_grid.appendChild(message);
}

function setLoggedOut() {
  currentAdminUser = null;
  currentProfile = null;

  renderAuthForms();

  resetChats();
  resetStats();
  products = [];
  showProductsMessage('Inicia sesión en la pestaña de usuario para ver tus productos.');
}

function setLoggedIn(user, profile) {
  currentAdminUser = user;
  currentProfile = profile;

  const name = profile.user_name || profile.email || user.email || 'Administrador';
  account_initial.textContent = name.charAt(0).toUpperCase();
  account_name.textContent = name;
  account_email.textContent = profile.email || user.email || '';

  login_error.textContent = '';
  renderAuthForms();

  loadProducts();
  loadSale();
  startChats();
  loadStats();
}

// Lee la sesión guardada y decide si mostrar el login o la cuenta.
// El contador evita que una respuesta lenta pise a otra más reciente.
let sessionCheck = 0;

async function applySession() {
  const mine = ++sessionCheck;

  const { data: { session } } = await db.auth.getSession();
  if (mine !== sessionCheck) return;

  if (!session) {
    setLoggedOut();
    return;
  }

  // Misma sesión que ya está abierta: no recargamos nada
  if (currentAdminUser && currentAdminUser.id === session.user.id) return;

  const { data: profile, error } = await db
    .from('users')
    .select('user_name, email, admin')
    .eq('id', session.user.id)
    .single();
  if (mine !== sessionCheck) return;

  // Error distinto de "no existe la fila": probablemente sin conexión, no cerramos la sesión
  if (error && error.code !== 'PGRST116') {
    login_error.textContent = 'No se pudo comprobar tu cuenta. Revisa tu conexión.';
    setLoggedOut();
    return;
  }

  if (!profile || !profile.admin) {
    login_error.textContent = 'Esta cuenta no tiene permisos de administrador.';
    await db.auth.signOut();
    setLoggedOut();
    return;
  }

  setLoggedIn(session.user, profile);
}

login_form.addEventListener('submit', async (e) => {
  e.preventDefault();
  login_error.textContent = '';
  login_notice.textContent = '';

  if (!supabaseReady) {
    login_error.textContent = 'No se pudo conectar con Supabase. Revisa los scripts de index.html.';
    return;
  }

  const email = login_email.value.trim();
  const password = login_password.value;
  if (!email || !password) {
    login_error.textContent = 'Escribe tu correo y tu contraseña.';
    return;
  }

  login_submit.disabled = true;
  login_submit.textContent = 'Entrando...';

  const { error } = await db.auth.signInWithPassword({ email, password });

  login_submit.disabled = false;
  login_submit.textContent = 'Entrar';

  if (error) {
    login_error.textContent = friendlyAuthError(error);
    return;
  }
  login_password.value = '';
  // El resto lo hace onAuthStateChange -> applySession()
});

logout_button.addEventListener('click', async () => {
  logout_button.disabled = true;
  await db.auth.signOut();
  logout_button.disabled = false;
  setLoggedOut();
});

register_form.addEventListener('submit', async (e) => {
  e.preventDefault();
  reg_error.textContent = '';

  if (!supabaseReady) {
    reg_error.textContent = 'No se pudo conectar con Supabase. Revisa los scripts de index.html.';
    return;
  }

  const name = reg_name.value.trim();
  const email = reg_email.value.trim();
  const password = reg_password.value;

  if (!name || !email || !password) {
    reg_error.textContent = 'Rellena todos los campos.';
    return;
  }
  if (password.length < 6) {
    reg_error.textContent = 'La contraseña debe tener al menos 6 caracteres.';
    return;
  }
  if (password !== reg_password2.value) {
    reg_error.textContent = 'Las contraseñas no coinciden.';
    return;
  }

  register_submit.disabled = true;
  register_submit.textContent = 'Creando cuenta...';
  suppressAuthEvents = true;   // no queremos que el login automático dispare applySession

  try {
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { user_name: name } }
    });

    if (error) {
      reg_error.textContent = friendlySignUpError(error);
      return;
    }

    // Correo ya registrado: Supabase no da error, devuelve un usuario sin identidades
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      reg_error.textContent = 'Ya existe una cuenta con ese correo.';
      return;
    }

    let message;
    if (data.session) {
      // Sin confirmación por correo: ya hay sesión. Intentamos guardar el perfil en la tabla users
      // (si un trigger de Supabase ya lo crea, esto no cambia nada) y cerramos: aún no es admin.
      await db.from('users').upsert({ id: data.user.id, user_name: name, email }, { onConflict: 'id' });
      await db.auth.signOut();
      message = 'Cuenta creada. Un administrador debe darte permisos antes de que puedas entrar.';
    } else {
      message = 'Cuenta creada. Confirma tu correo y después un administrador debe darte permisos para entrar.';
    }

    register_form.reset();
    login_email.value = email;
    setAuthMode('login');
    login_notice.textContent = message;
  } finally {
    suppressAuthEvents = false;
    register_submit.disabled = false;
    register_submit.textContent = 'Crear cuenta';
  }
});

function initAuth() {
  if (!supabaseReady) {
    login_error.textContent = 'No se pudo conectar con Supabase. Revisa los scripts de index.html.';
    setLoggedOut();
    return;
  }

  db.auth.onAuthStateChange((event) => {
    if (event === 'TOKEN_REFRESHED' || suppressAuthEvents) return;
    // No se llama a Supabase dentro del propio callback (puede bloquearse): se aplaza
    setTimeout(applySession, 0);
  });

  applySession();
}

//---------------ALMACENAMIENTO EN SUPABASE----------------//
const MAX_IMAGES = 6;
const MAX_TAGS = 8;

// price = null en la base de datos significa "Under request"
// sold = true -> en la web del cliente se muestra "Sold" en vez del precio
function formatPrice(price, sold = false) {
  if (sold) {
    const base = formatPrice(price);
    return base === 'Under request' ? 'Sold' : 'Sold · ' + base;
  }
  if (price === null || price === undefined || isNaN(Number(price))) return 'Under request';
  const n = Number(price);
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(n);
}

let products = [];
const product_grid = document.getElementById('product_grid');

async function loadProducts() {
  product_grid.innerHTML = '<p class="empty_text">Cargando productos...</p>';

  const { data, error } = await db
    .from('products')
    .select(`
      *,
      previews ( id, url, type ),
      product_tags ( tags ( id, name ) )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error leyendo productos:', error);
    product_grid.innerHTML = '<p class="empty_text">Error al cargar productos.</p>';
    return;
  }

  products = data.map(item => ({
    id: item.id,
    name: item.title,
    desc: item.description || '',
    price: item.price === null || item.price === undefined ? null : Number(item.price),
    sold: item.sold === true,
    images: (item.previews || [])
      .filter(p => p.type === 'image')
      .map(p => p.url),
    tags: (item.product_tags || [])
      .map(pt => pt.tags?.name)
      .filter(Boolean)
  }));

  renderProducts();
}

//---------------RENDER DE LA LISTA----------------//
function createTagChip(text, onRemove) {
  const chip = document.createElement('li');
  chip.className = 'tag_chip';

  if (onRemove) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'tag_remove';
    remove.textContent = text + ' ×';
    remove.setAttribute('aria-label', 'Quitar etiqueta ' + text);
    remove.addEventListener('click', onRemove);
    chip.appendChild(remove);
  } else {
    chip.textContent = text;
  }
  return chip;
}

function renderProducts() {
  product_grid.innerHTML = '';
  product_grid.appendChild(sale_card);

  if (products.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty_text';
    empty.textContent = 'Aún no hay productos. Pulsa + para añadir el primero.';
    product_grid.appendChild(empty);
    return;
  }

  products.forEach(prod => {
    const card = document.createElement('article');
    card.className = 'product';
    card.id = 'product' + prod.id;

    const overlay = document.createElement('button');
    overlay.type = 'button';
    overlay.className = 'product_input_overlay';
    overlay.setAttribute('aria-label', 'Ver ' + prod.name);
    overlay.addEventListener('click', () => openDetail(prod.id));

    const img = document.createElement('img');
    img.className = 'product_img';
    img.src = prod.images[0] || '';
    img.alt = prod.name;

    const info = document.createElement('header');
    info.className = 'product_info';

    const name = document.createElement('h3');
    name.className = 'product_name';
    name.textContent = prod.name;

    const tags = document.createElement('ul');
    tags.className = 'tag_list';
    prod.tags.slice(0, 3).forEach(t => tags.appendChild(createTagChip(t)));
    if (prod.tags.length > 3) tags.appendChild(createTagChip('+' + (prod.tags.length - 3)));

    const price = document.createElement('p');
    price.className = 'product_price';
    price.textContent = formatPrice(prod.price, prod.sold);
    price.classList.toggle('is_sold', prod.sold);

    info.appendChild(name);
    info.appendChild(price);
    info.appendChild(tags);
    card.appendChild(overlay);
    card.appendChild(img);
    card.appendChild(info);
    product_grid.appendChild(card);
  });
}

//---------------CREAR / EDITAR----------------//
const creator_form = document.getElementById('creator_form');
const creator_title = document.getElementById('creator_title');
const image_input = document.getElementById('image_input');
const image_previews = document.getElementById('image_previews');
const add_image_tile = document.getElementById('add_image_tile');
const title_input = document.getElementById('title_input');
const desc_input = document.getElementById('desc_input');
const desc_counter = document.getElementById('desc_counter');
const price_input = document.getElementById('price_input');
const price_request_input = document.getElementById('price_request_input');
const sold_input = document.getElementById('sold_input');
const sold_row = document.getElementById('sold_row');
const tag_input = document.getElementById('tag_input');
const add_tag_button = document.getElementById('add_tag_button');
const tag_list = document.getElementById('tag_list');
const creator_error = document.getElementById('creator_error');

let editingId = null;
let draftImages = [];
let draftTags = [];

function openCreator(prod) {
  editingId = prod ? prod.id : null;
  draftImages = prod
    ? prod.images.map(url => ({ previewUrl: url, existingUrl: url }))
    : [];
  draftTags = prod ? [...prod.tags] : [];

  creator_title.textContent = prod ? 'Editar producto' : 'Nuevo producto';
  title_input.value = prod ? prod.name : '';
  desc_input.value = prod ? (prod.desc || '') : '';
  updateDescCounter();

  const hasPrice = prod && prod.price !== null && prod.price !== undefined;
  price_request_input.checked = !hasPrice;
  price_input.value = hasPrice ? prod.price : '';
  syncPriceInput();

  // "Vendido" solo tiene sentido al editar un producto que ya existe
  sold_input.checked = !!(prod && prod.sold);
  sold_row.style.display = prod ? 'flex' : 'none';

  tag_input.value = '';
  creator_error.textContent = '';

  renderDraftImages();
  renderDraftTags();
  product_creator.scrollTop = 0;
  product_creator.style.transform = 'translateY(0)';
}

function closeCreator() {
  product_creator.style.transform = 'translateY(150vh)';
  moveCircleToCurrentPage();
}

close_product_creator.addEventListener('click', closeCreator);

function updateDescCounter() {
  desc_counter.textContent = `${desc_input.value.length} / ${desc_input.maxLength}`;
}

desc_input.addEventListener('input', updateDescCounter);

// "Under request" desactiva el campo del precio
function syncPriceInput() {
  price_input.disabled = price_request_input.checked;
  if (price_request_input.checked) price_input.value = '';
}

price_request_input.addEventListener('change', () => {
  syncPriceInput();
  if (!price_request_input.checked) price_input.focus();
});

function compressImageFile(file, maxSize = 1000, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('Error comprimiendo imagen'));
          resolve({
            blob,
            previewUrl: URL.createObjectURL(blob)
          });
        }, 'image/jpeg', quality);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

image_input.addEventListener('change', async () => {
  const files = Array.from(image_input.files);
  creator_error.textContent = '';

  for (const file of files) {
    if (draftImages.length >= MAX_IMAGES) {
      creator_error.textContent = `Máximo ${MAX_IMAGES} imágenes por producto.`;
      break;
    }
    try {
      const compressed = await compressImageFile(file);
      draftImages.push({
        previewUrl: compressed.previewUrl,
        file: compressed.blob
      });
    } catch (err) {
      creator_error.textContent = 'No se pudo leer una de las imágenes.';
    }
  }

  image_input.value = '';
  renderDraftImages();
});

function renderDraftImages() {
  image_previews.querySelectorAll('.preview_item').forEach(el => el.remove());

  draftImages.forEach((itemObj, i) => {
    const item = document.createElement('li');
    item.className = 'preview_item';

    const img = document.createElement('img');
    img.src = itemObj.previewUrl;
    img.alt = 'Imagen ' + (i + 1);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove_badge';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Quitar imagen ' + (i + 1));
    remove.addEventListener('click', () => {
      draftImages.splice(i, 1);
      renderDraftImages();
    });

    item.appendChild(img);
    item.appendChild(remove);
    image_previews.insertBefore(item, add_image_tile);
  });

  add_image_tile.style.display = draftImages.length >= MAX_IMAGES ? 'none' : 'flex';
}

function addTag() {
  const value = tag_input.value.trim().toLowerCase();
  if (!value) return;

  if (draftTags.includes(value)) {
    creator_error.textContent = 'Esa etiqueta ya está añadida.';
  } else if (draftTags.length >= MAX_TAGS) {
    creator_error.textContent = `Máximo ${MAX_TAGS} etiquetas.`;
  } else {
    draftTags.push(value);
    creator_error.textContent = '';
    renderDraftTags();
  }
  tag_input.value = '';
}

function renderDraftTags() {
  tag_list.innerHTML = '';
  draftTags.forEach((tag, i) => {
    tag_list.appendChild(createTagChip(tag, () => {
      draftTags.splice(i, 1);
      renderDraftTags();
    }));
  });
}

add_tag_button.addEventListener('click', addTag);
tag_input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    addTag();
  }
});

async function uploadImageToStorage(blob, index) {
  const fileName = `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await db.storage
    .from('productos')
    .upload(fileName, blob, { contentType: 'image/jpeg' });

  if (error) throw error;

  const { data } = db.storage.from('productos').getPublicUrl(fileName);
  return data.publicUrl;
}

async function syncProductTags(productId, tagsArray) {
  await db.from('product_tags').delete().eq('product_id', productId);

  for (const tagName of tagsArray) {
    let { data: tag } = await db.from('tags').select('id').eq('name', tagName).maybeSingle();
    if (!tag) {
      const { data: newTag } = await db.from('tags').insert({ name: tagName }).select('id').single();
      tag = newTag;
    }
    if (tag) {
      await db.from('product_tags').insert({ product_id: productId, tag_id: tag.id });
    }
  }
}

creator_form.addEventListener('submit', async (e) => {
  e.preventDefault();
  addTag();

  const name = title_input.value.trim();
  const desc = desc_input.value.trim();
  if (!name) {
    creator_error.textContent = 'Escribe un título para el producto.';
    return;
  }
  if (draftImages.length === 0) {
    creator_error.textContent = 'Añade al menos una imagen.';
    return;
  }

  // null = "Under request"
  let price = null;
  if (!price_request_input.checked) {
    const raw = price_input.value.trim().replace(/\s|€/g, '').replace(',', '.');
    const parsed = Number(raw);
    if (raw === '' || !isFinite(parsed) || parsed < 0) {
      creator_error.textContent = 'Escribe un precio válido o marca "Under request".';
      return;
    }
    price = Math.round(parsed * 100) / 100;
  }

  const submitBtn = creator_form.querySelector('button[type="submit"]');
  const originalBtnText = submitBtn.textContent;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Publicando...';
  creator_error.textContent = '';

  try {
    let productId = editingId;

    if (editingId === null) {
      const { data: newProd, error } = await db
        .from('products')
        .insert({
          title: name,
          description: desc,
          price: price,
          seller_id: currentAdminUser.id
        })
        .select('id')
        .single();

      if (error) throw error;
      productId = newProd.id;
    } else {
      const { error } = await db
        .from('products')
        .update({ title: name, description: desc, price: price, sold: sold_input.checked })
        .eq('id', editingId);

      if (error) throw error;
    }

    const finalUrls = [];
    for (let i = 0; i < draftImages.length; i++) {
      const item = draftImages[i];
      if (item.existingUrl) {
        finalUrls.push(item.existingUrl);
      } else if (item.file) {
        const publicUrl = await uploadImageToStorage(item.file, i);
        finalUrls.push(publicUrl);
      }
    }

    await db.from('previews').delete().eq('product_id', productId).eq('type', 'image');
    const previewsToInsert = finalUrls.map(url => ({
      product_id: productId,
      url: url,
      type: 'image'
    }));
    const { error: prevError } = await db.from('previews').insert(previewsToInsert);
    if (prevError) throw prevError;

    await syncProductTags(productId, draftTags);

    await loadProducts();
    closeCreator();
  } catch (err) {
    console.error('Error guardando en Supabase:', err);
    const msg = err.message || '';
    creator_error.textContent = /sold/i.test(msg) && /column/i.test(msg)
      ? 'Falta la columna "sold" en la tabla products de Supabase. Créala y vuelve a guardar.'
      : 'Error al publicar: ' + (msg || 'Inténtalo de nuevo');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = originalBtnText;
  }
});

//---------------VISTA DE DETALLE----------------//
const detail_gallery = document.getElementById('detail_gallery');
const detail_title = document.getElementById('detail_title');
const detail_desc = document.getElementById('detail_desc');
const detail_price = document.getElementById('detail_price');
const detail_tags = document.getElementById('detail_tags');
const edit_product = document.getElementById('edit_product');
const delete_product = document.getElementById('delete_product');

let currentDetailId = null;

function openDetail(id) {
  const prod = products.find(p => p.id === id);
  if (!prod) return;
  currentDetailId = id;

  detail_gallery.innerHTML = '';
  prod.images.forEach((src, i) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = prod.name + ' ' + (i + 1);
    detail_gallery.appendChild(img);
  });
  detail_gallery.scrollLeft = 0;

  detail_title.textContent = prod.name;
  detail_price.textContent = formatPrice(prod.price, prod.sold);
  detail_price.classList.toggle('is_sold', prod.sold);
  detail_desc.textContent = prod.desc || '';
  detail_desc.hidden = !prod.desc;

  detail_tags.innerHTML = '';
  prod.tags.forEach(t => detail_tags.appendChild(createTagChip(t)));

  close_view.scrollTop = 0;
  close_view.style.transform = 'translateY(0)';
}

function closeDetail() {
  close_view.style.transform = 'translateY(150vh)';
}

close_close_view.addEventListener('click', closeDetail);

edit_product.addEventListener('click', () => {
  const prod = products.find(p => p.id === currentDetailId);
  if (!prod) return;
  closeDetail();
  openCreator(prod);
});

delete_product.addEventListener('click', async () => {
  if (!confirm('¿Seguro que quieres borrar este producto?')) return;

  delete_product.disabled = true;
  delete_product.textContent = 'Borrando...';

  const { error } = await db.from('products').delete().eq('id', currentDetailId);

  delete_product.disabled = false;
  delete_product.textContent = 'Borrar';

  if (error) {
    alert('Error al borrar el producto: ' + error.message);
    return;
  }

  await loadProducts();
  closeDetail();
});

//---------------REBAJAS----------------//
// Tabla `sales` (se crea con rebajas.sql). Solo hay unas rebajas activas a la vez: las
// últimas creadas cuyo ends_at no ha pasado. La web del cliente las lee y calcula los precios.
// OJO: si cambias los temas, cámbialos también en Web/public_supabase.js
const SALE_THEMES = {
    general:     { name: "General",       bg: "#0C243D", fg: "#FFFFFF", accent: "#31C8FF", icon: '<path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="7.5" cy="7.5" r="1.3"/>' },
    navidad:     { name: "Navidad",       bg: "#8F1A2B", fg: "#FFFFFF", accent: "#F6D77A", icon: '<path d="M12 2l4.5 6H14l4 5h-3l4.5 6h-15L9 13H6l4-5H7.5z"/><path d="M12 19v3"/>' },
    enero:       { name: "Enero",         bg: "#DCEFFA", fg: "#0C243D", accent: "#0B6AAE", icon: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>' },
    sanvalentin: { name: "San Valentín",  bg: "#B3164F", fg: "#FFFFFF", accent: "#FFD6E4", icon: '<path d="M12 21C5 15.5 2.5 12 2.5 8.3A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 9.5 1.8C21.5 12 19 15.5 12 21z"/>' },
    primavera:   { name: "Primavera",     bg: "#F9D5E2", fg: "#4A1530", accent: "#A81E5B", icon: '<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="6" r="3.3"/><circle cx="17.7" cy="10.1" r="3.3"/><circle cx="15.5" cy="16.9" r="3.3"/><circle cx="8.5" cy="16.9" r="3.3"/><circle cx="6.3" cy="10.1" r="3.3"/>' },
    verano:      { name: "Verano",        bg: "#FFC93C", fg: "#3A2400", accent: "#A62A0B", icon: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>' },
    otono:       { name: "Otoño",         bg: "#7A3B12", fg: "#FFFFFF", accent: "#FFC978", icon: '<path d="M5 19C3 9 10 3 21 3c0 11-6 18-16 16z"/><path d="M3 21L15 9"/>' },
    blackfriday: { name: "Black Friday",  bg: "#0A0A0A", fg: "#FFFFFF", accent: "#FFD400", icon: '<path d="M13 2L4 14h7l-1 8 10-13h-7z"/>' }
};
function getSaleTheme(key) {
    return SALE_THEMES[key] || SALE_THEMES.general;
}

function saleIcon(theme) {
    return `<svg class="sale-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${theme.icon}</svg>`;
}

// Pasa los colores del tema al CSS (--sale-bg, --sale-fg, --sale-accent)
function paintSaleTheme(el, theme) {
    el.style.setProperty("--sale-bg", theme.bg);
    el.style.setProperty("--sale-fg", theme.fg);
    el.style.setProperty("--sale-accent", theme.accent);
}

const SALE_DEFAULT_TITLES = {
  general: 'Rebajas', navidad: 'Rebajas de Navidad', enero: 'Rebajas de enero', sanvalentin: 'Rebajas de San Valentín',
  primavera: 'Rebajas de primavera', verano: 'Rebajas de verano', otono: 'Rebajas de otoño', blackfriday: 'Black Friday'
};
const SALE_TABLE_MISSING = 'Falta la tabla de rebajas en Supabase. Ejecuta el archivo rebajas.sql y vuelve a abrir la app.';

const sale_window = document.getElementById('sale_window');
const sale_window_title = document.getElementById('sale_window_title');
const sale_form = document.getElementById('sale_form');
const sale_themes = document.getElementById('sale_themes');
const sale_title = document.getElementById('sale_title');
const sale_percent = document.getElementById('sale_percent');
const sale_date = document.getElementById('sale_date');
const sale_time = document.getElementById('sale_time');
const sale_preview = document.getElementById('sale_preview');
const sale_error = document.getElementById('sale_error');
const save_sale = document.getElementById('save_sale');
const end_sale = document.getElementById('end_sale');

let currentSale = null;      // fila activa de `sales` (o null)
let editingSaleId = null;

// Tarjeta que encabeza la lista de productos: estado de las rebajas + botón
const sale_card = document.createElement('article');
sale_card.className = 'sale_card';

function saleEndText(date) {
  return date.toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

function renderSaleCard(message = '') {
  sale_card.innerHTML = '';
  sale_card.classList.toggle('active', !!currentSale);

  const text = document.createElement('div');
  text.className = 'sale_card_text';
  const title = document.createElement('h3');
  const detail = document.createElement('p');
  if (currentSale) {
    paintSaleTheme(sale_card, getSaleTheme(currentSale.theme));
    title.textContent = `${currentSale.title} · −${currentSale.percent}%`;
    detail.textContent = 'Hasta el ' + saleEndText(new Date(currentSale.ends_at));
  } else {
    title.textContent = 'Rebajas';
    detail.textContent = message || 'No hay rebajas activas.';
  }
  text.append(title, detail);
  sale_card.appendChild(text);

  if (!message) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary_button';
    button.textContent = currentSale ? 'Editar' : 'Crear';
    button.setAttribute('aria-label', currentSale ? 'Editar rebajas' : 'Crear rebajas');
    button.addEventListener('click', openSaleWindow);
    sale_card.appendChild(button);
  }
}

async function loadSale() {
  const { data, error } = await db
    .from('sales')
    .select('*')
    .gt('ends_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1);

  currentSale = error ? null : data[0] || null;
  if (error) {
    console.error('Error leyendo rebajas:', error);
    renderSaleCard(isMissingTableError(error) ? SALE_TABLE_MISSING : 'No se pudieron cargar las rebajas. Revisa tu conexión.');
    return;
  }
  renderSaleCard();
}

// Cuando pasa la hora de fin, la tarjeta vuelve a "No hay rebajas activas"
setInterval(() => {
  if (currentSale && new Date(currentSale.ends_at) <= new Date()) {
    currentSale = null;
    renderSaleCard();
  }
}, 5000);

// ---- Formulario ----
Object.entries(SALE_THEMES).forEach(([key, theme]) => {
  const label = document.createElement('label');
  label.className = 'sale_theme';
  paintSaleTheme(label, theme);
  label.innerHTML = `<input type="radio" name="sale_theme" value="${key}">${saleIcon(theme)}<span>${theme.name}</span>`;
  sale_themes.appendChild(label);
});

function selectedSaleTheme() {
  const checked = sale_themes.querySelector('input:checked');
  return checked ? checked.value : 'general';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toDateInput(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function saleFormEnd() {
  if (!sale_date.value || !sale_time.value) return null;
  const end = new Date(`${sale_date.value}T${sale_time.value}`);
  return isNaN(end) ? null : end;
}

// Descuento escrito (entero de 1 a 99) o null si no vale
function saleFormPercent() {
  const raw = sale_percent.value.trim();
  return /^[1-9][0-9]?$/.test(raw) ? Number(raw) : null;
}

function updateSalePreview() {
  const theme = getSaleTheme(selectedSaleTheme());
  const percent = saleFormPercent();
  const end = saleFormEnd();
  paintSaleTheme(sale_preview, theme);

  sale_preview.innerHTML = saleIcon(theme);
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = (sale_title.value.trim() || 'Título') + (percent ? ` · −${percent}%` : '');
  const detail = document.createElement('p');
  detail.textContent = 'En todos los productos' + (end ? ' hasta el ' + saleEndText(end) : '');
  text.append(title, detail);
  if (percent) {
    const example = document.createElement('p');
    const before = document.createElement('del');
    before.textContent = formatPrice(100);
    example.append('Ejemplo: ', before, ' ' + formatPrice(100 - percent));
    text.appendChild(example);
  }
  sale_preview.appendChild(text);
}

// Al elegir tema se propone su título, salvo que ya se haya escrito uno propio
sale_themes.addEventListener('change', () => {
  const current = sale_title.value.trim();
  if (!current || Object.values(SALE_DEFAULT_TITLES).includes(current)) {
    sale_title.value = SALE_DEFAULT_TITLES[selectedSaleTheme()];
  }
});
sale_form.addEventListener('input', () => { sale_error.textContent = ''; updateSalePreview(); });
sale_form.addEventListener('change', updateSalePreview);

function openSaleWindow() {
  const sale = currentSale;
  editingSaleId = sale ? sale.id : null;

  // Por defecto: dentro de una semana, a las 23:59
  let end = new Date();
  if (sale) end = new Date(sale.ends_at);
  else {
    end.setDate(end.getDate() + 7);
    end.setHours(23, 59, 0, 0);
  }

  const themeKey = sale && SALE_THEMES[sale.theme] ? sale.theme : 'general';
  sale_themes.querySelector(`input[value="${themeKey}"]`).checked = true;
  sale_title.value = sale ? sale.title : SALE_DEFAULT_TITLES.general;
  sale_percent.value = sale ? sale.percent : '';
  sale_date.min = toDateInput(new Date());
  sale_date.value = toDateInput(end);
  sale_time.value = `${pad2(end.getHours())}:${pad2(end.getMinutes())}`;

  sale_window_title.textContent = sale ? 'Editar rebajas' : 'Crear rebajas';
  save_sale.textContent = sale ? 'Guardar cambios' : 'Publicar rebajas';
  end_sale.hidden = !sale;
  sale_error.textContent = '';
  updateSalePreview();

  sale_window.scrollTop = 0;
  sale_window.style.transform = 'translateY(0)';
}

function closeSaleWindow() {
  sale_window.style.transform = 'translateY(150vh)';
}

document.getElementById('close_sale').addEventListener('click', closeSaleWindow);

function saleSaveError(error) {
  console.error('Error guardando rebajas:', error);
  return isMissingTableError(error) ? SALE_TABLE_MISSING : 'No se pudieron guardar las rebajas: ' + (error.message || 'inténtalo de nuevo');
}

sale_form.addEventListener('submit', async (e) => {
  e.preventDefault();
  sale_error.textContent = '';

  const title = sale_title.value.trim();
  const percent = saleFormPercent();
  const end = saleFormEnd();
  if (!title) { sale_error.textContent = 'Escribe un título para las rebajas.'; return; }
  if (!percent) { sale_error.textContent = 'El descuento tiene que ser un número entero entre 1 y 99.'; return; }
  if (!end) { sale_error.textContent = 'Elige el día y la hora en que terminan.'; return; }
  if (end <= new Date()) { sale_error.textContent = 'La fecha de fin ya ha pasado. Elige una posterior.'; return; }

  const row = { title, percent, theme: selectedSaleTheme(), ends_at: end.toISOString() };
  const originalText = save_sale.textContent;
  save_sale.disabled = end_sale.disabled = true;
  save_sale.textContent = 'Guardando...';

  const query = editingSaleId === null
    ? db.from('sales').insert(row)
    : db.from('sales').update(row).eq('id', editingSaleId);
  const { data, error } = await query.select().single();

  save_sale.disabled = end_sale.disabled = false;
  save_sale.textContent = originalText;

  if (error) {
    sale_error.textContent = saleSaveError(error);
    return;
  }
  currentSale = data;
  renderSaleCard();
  closeSaleWindow();
});

end_sale.addEventListener('click', async () => {
  if (!confirm('¿Terminar las rebajas ahora? La web volverá a mostrar los precios normales.')) return;
  sale_error.textContent = '';
  save_sale.disabled = end_sale.disabled = true;

  // Se cierran todas las que sigan abiertas, por si se crearon desde dos dispositivos
  const now = new Date().toISOString();
  const { data, error } = await db.from('sales').update({ ends_at: now }).gt('ends_at', now).select();

  save_sale.disabled = end_sale.disabled = false;

  if (error || data.length === 0) {
    sale_error.textContent = error ? saleSaveError(error) : 'No se pudieron terminar las rebajas. Comprueba que tu cuenta es de administrador.';
    return;
  }
  currentSale = null;
  renderSaleCard();
  closeSaleWindow();
});

//---------------CHATS CON USUARIOS (SUPABASE)----------------//
const chats_prompt = document.getElementById('chats_prompt');
const chats_status = document.getElementById('chats_status');
const chat_list = document.getElementById('chat_list');
const go_login = document.getElementById('go_login');

const chat_window = document.getElementById('chat_window');
const close_chat = document.getElementById('close_chat');
const chat_avatar = document.getElementById('chat_avatar');
const chat_title = document.getElementById('chat_title');
const chat_subtitle = document.getElementById('chat_subtitle');
const chat_messages = document.getElementById('chat_messages');
const chat_error = document.getElementById('chat_error');
const chat_form = document.getElementById('chat_form');
const chat_text = document.getElementById('chat_text');
const chat_send = document.getElementById('chat_send');

let chatsData = [];            // [{ id, created_at, other, last }]
let activeChat = null;
let inboxChannel = null;       // canal realtime con todos los mensajes nuevos
let renderedKeys = new Set();  // mensajes ya dibujados (evita duplicados)
let lastRenderedDay = '';
let ignoredChatIds = new Set();
let chatsLoadId = 0;
let sendingMessage = false;

go_login.addEventListener('click', () => goToPage(USER_PAGE));

// ---- Utilidades ----
function chatName(chat) {
  return chat.other.user_name || chat.other.email || 'Usuario';
}

function chatClock(iso) {
  return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function startOfToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function chatListTime(iso) {
  const ts = new Date(iso).getTime();
  if (ts >= startOfToday()) return chatClock(iso);
  if (ts >= startOfToday() - 86400000) return 'ayer';
  return new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
}

function chatDayLabel(iso) {
  const ts = new Date(iso).getTime();
  if (ts >= startOfToday()) return 'Hoy';
  if (ts >= startOfToday() - 86400000) return 'Ayer';
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

function chatActivity(chat) {
  return Date.parse(chat.last ? chat.last.send_date : chat.created_at) || 0;
}

function sortChats() {
  chatsData.sort((a, b) => chatActivity(b) - chatActivity(a));
}

function messageKey(msg) {
  return msg.id !== undefined && msg.id !== null ? 'id:' + msg.id : [msg.sender_id, msg.send_date, msg.text].join('|');
}

// ---- Lista de chats ----
async function loadChats() {
  const myLoad = ++chatsLoadId;
  chats_status.textContent = 'Cargando chats...';

  const raw = await obtenerBandejaChatsAdmin();   // de admin_supabase.js
  const ids = raw.map(c => c.id);

  // Último mensaje de cada chat (una sola consulta)
  const lastByChat = {};
  if (ids.length > 0) {
    const { data } = await db
      .from('messages')
      .select('chat_id, text, send_date, sender_id')
      .in('chat_id', ids)
      .order('send_date', { ascending: false })
      .limit(500);
    (data || []).forEach(m => {
      if (!lastByChat[m.chat_id]) lastByChat[m.chat_id] = m;
    });
  }

  if (myLoad !== chatsLoadId || !currentAdminUser) return;

  chatsData = raw.map(c => {
    const other = c.user1 && c.user1.id === currentAdminUser.id ? c.user2 : c.user1;
    return { id: c.id, created_at: c.created_at, other: other || {}, last: lastByChat[c.id] || null };
  });

  sortChats();
  renderChatList();
}

function renderChatList() {
  chat_list.innerHTML = '';

  if (chatsData.length === 0) {
    chats_status.textContent = 'Todavía no tienes chats con usuarios.';
    return;
  }
  chats_status.textContent = '';

  chatsData.forEach(chat => {
    const item = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat_item';
    button.setAttribute('aria-label', 'Abrir chat con ' + chatName(chat));
    button.addEventListener('click', () => openChat(chat));

    const avatar = document.createElement('span');
    avatar.className = 'chat_avatar';
    avatar.textContent = chatName(chat).charAt(0).toUpperCase();

    const text = document.createElement('span');
    text.className = 'chat_item_text';

    const name = document.createElement('strong');
    name.className = 'chat_item_name';
    name.textContent = chatName(chat);

    const preview = document.createElement('span');
    preview.className = 'chat_preview';
    preview.textContent = chat.last
      ? (chat.last.sender_id === currentAdminUser.id ? 'Tú: ' : '') + chat.last.text
      : 'Sin mensajes todavía';

    text.appendChild(name);
    text.appendChild(preview);

    const time = document.createElement('time');
    time.className = 'chat_time';
    if (chat.last) {
      time.dateTime = chat.last.send_date;
      time.textContent = chatListTime(chat.last.send_date);
    }

    button.appendChild(avatar);
    button.appendChild(text);
    button.appendChild(time);
    item.appendChild(button);
    chat_list.appendChild(item);
  });
}

// ---- Conversación ----
function createMessageItem(msg, isNew) {
  const item = document.createElement('li');
  item.className = 'message ' + (msg.sender_id === currentAdminUser.id ? 'mine' : 'theirs') + (isNew ? ' new' : '');

  const bubble = document.createElement('p');
  bubble.className = 'bubble';
  bubble.textContent = msg.text;

  const time = document.createElement('time');
  time.className = 'message_time';
  time.dateTime = msg.send_date;
  time.textContent = chatClock(msg.send_date);

  item.appendChild(bubble);
  item.appendChild(time);
  return item;
}

function appendMessage(msg, isNew) {
  const key = messageKey(msg);
  if (renderedKeys.has(key)) return;
  renderedKeys.add(key);

  const hint = chat_messages.querySelector('.chat_hint');
  if (hint) hint.remove();

  const dayKey = new Date(msg.send_date).toDateString();
  if (dayKey !== lastRenderedDay) {
    lastRenderedDay = dayKey;
    const separator = document.createElement('li');
    separator.className = 'day_separator';
    separator.textContent = chatDayLabel(msg.send_date);
    chat_messages.appendChild(separator);
  }

  chat_messages.appendChild(createMessageItem(msg, isNew));
}

function showChatHint(text) {
  chat_messages.innerHTML = '';
  const hint = document.createElement('li');
  hint.className = 'chat_hint';
  hint.textContent = text;
  chat_messages.appendChild(hint);
}

function scrollChatToBottom(smooth) {
  chat_messages.scrollTo({ top: chat_messages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

async function openChat(chat) {
  activeChat = chat;

  chat_title.textContent = chatName(chat);
  chat_subtitle.textContent = chat.other.user_name && chat.other.email ? chat.other.email : '';
  chat_avatar.textContent = chatName(chat).charAt(0).toUpperCase();
  chat_error.textContent = '';
  chat_text.value = '';
  resizeChatText();
  chat_send.disabled = true;

  renderedKeys = new Set();
  lastRenderedDay = '';
  showChatHint('Cargando mensajes...');
  chat_window.style.transform = 'translateY(0)';

  const history = await obtenerHistorialChat(chat.id);   // de admin_supabase.js
  if (activeChat !== chat) return;   // se cerró mientras cargaba

  chat_messages.innerHTML = '';
  if (history.length === 0) {
    showChatHint('Todavía no hay mensajes en este chat.');
  } else {
    history.forEach(msg => appendMessage(msg, false));
  }
  scrollChatToBottom(false);
}

function closeChatWindow() {
  chat_window.style.transform = 'translateY(150vh)';
  activeChat = null;
}

close_chat.addEventListener('click', closeChatWindow);

// Mensaje nuevo (de la otra persona por realtime, o enviado por mí)
function handleNewMessage(msg) {
  const chat = chatsData.find(c => c.id === msg.chat_id);

  if (!chat) {
    // Chat que no conocemos (p. ej. uno nuevo): lo recargamos una vez
    if (!ignoredChatIds.has(msg.chat_id)) {
      ignoredChatIds.add(msg.chat_id);
      loadChats();
    }
    return;
  }

  if (!chat.last || Date.parse(msg.send_date) >= Date.parse(chat.last.send_date)) {
    chat.last = { chat_id: msg.chat_id, text: msg.text, send_date: msg.send_date, sender_id: msg.sender_id };
  }
  sortChats();
  renderChatList();

  if (activeChat && activeChat.id === msg.chat_id) {
    appendMessage(msg, true);
    scrollChatToBottom(true);
  }
}

// ---- Enviar ----
async function sendChatMessage() {
  const text = chat_text.value.trim();
  if (!text || !activeChat || !currentAdminUser || sendingMessage) return;

  sendingMessage = true;
  chat_send.disabled = true;
  chat_error.textContent = '';

  const { data, error } = await db
    .from('messages')
    .insert({ chat_id: activeChat.id, sender_id: currentAdminUser.id, text })
    .select()
    .single();

  sendingMessage = false;

  if (error || !data) {
    chat_error.textContent = 'No se pudo enviar el mensaje. Inténtalo de nuevo.';
    chat_send.disabled = chat_text.value.trim() === '';
    return;
  }

  chat_text.value = '';
  resizeChatText();
  chat_send.disabled = true;
  handleNewMessage(data);   // si el realtime lo trae después, se ignora (ya está dibujado)
}

function resizeChatText() {
  chat_text.style.height = 'auto';
  chat_text.style.height = Math.min(chat_text.scrollHeight, 120) + 'px';
}

chat_text.addEventListener('input', () => {
  resizeChatText();
  chat_send.disabled = chat_text.value.trim() === '';
});

// En ordenador Enter envía (Shift+Enter = salto de línea); en el móvil Enter hace salto de línea
chat_text.addEventListener('keydown', (e) => {
  const hasKeyboard = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (hasKeyboard && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendChatMessage();
  }
});

chat_form.addEventListener('submit', (e) => {
  e.preventDefault();
  sendChatMessage();
});

// ---- Tiempo real ----
function startInbox() {
  stopInbox();
  inboxChannel = db
    .channel('admin-inbox')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => handleNewMessage(payload.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chats' },
      () => loadChats())
    .subscribe();
}

function stopInbox() {
  if (inboxChannel) {
    db.removeChannel(inboxChannel);
    inboxChannel = null;
  }
}

function startChats() {
  chats_prompt.hidden = true;
  loadChats();
  startInbox();
}

function resetChats() {
  chatsLoadId++;
  chatsData = [];
  ignoredChatIds = new Set();
  chat_list.innerHTML = '';
  chats_status.textContent = '';
  chats_prompt.hidden = false;
  closeChatWindow();
  stopInbox();
}


//---------------ESTADÍSTICAS (DATOS REALES)----------------//
// La web del cliente guarda una fila en site_visits por cada visita (una por sesión)
// y una fila en product_views cada vez que se abre un producto.
// Aquí se leen ya agrupadas desde las vistas site_visits_daily y product_view_counts.
const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const stats_status = document.getElementById('stats_status');
const stats_blocks = document.querySelectorAll('.stats_block');
const views_chart = document.getElementById('views_chart');
const months_chart = document.getElementById('months_chart');
const product_views_list = document.getElementById('product_views_list');

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs).forEach(k => el.setAttribute(k, attrs[k]));
  if (text !== undefined) el.textContent = text;
  return el;
}

const CHART = { w: 340, h: 190, l: 34, r: 10, t: 16, b: 26 };
const PLOT_W = CHART.w - CHART.l - CHART.r;
const PLOT_H = CHART.h - CHART.t - CHART.b;

function niceScale(max) {
  const safeMax = Math.max(max, 4);
  const rough = safeMax / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  return { step, top: step * Math.ceil(safeMax / step) };
}

function createChartSvg(label, top, step) {
  const svg = svgEl('svg', { viewBox: `0 0 ${CHART.w} ${CHART.h}`, role: 'img', 'aria-label': label });

  for (let i = 0; i <= top / step; i++) {
    const value = i * step;
    const y = CHART.t + PLOT_H - (value / top) * PLOT_H;
    svg.appendChild(svgEl('line', { x1: CHART.l, x2: CHART.w - CHART.r, y1: y, y2: y, class: 'chart_grid' }));
    svg.appendChild(svgEl('text', { x: CHART.l - 6, y: y + 3, 'text-anchor': 'end', class: 'chart_text' }, value >= 1000 ? (value / 1000) + 'k' : value));
  }
  return svg;
}

// Texto del tooltip con visitas totales y personas distintas
function visitsTitle(prefix, total, people) {
  return people === null
    ? `${prefix}: ${total} visitas`
    : `${prefix}: ${total} visitas · ${people} ${people === 1 ? 'persona' : 'personas'}`;
}

// Leyenda bajo la gráfica: visitas totales y personas distintas
function chartLegend() {
  const legend = document.createElement('p');
  legend.className = 'chart_legend';
  [['total', 'Visitas totales'], ['people', 'Personas distintas']].forEach(([kind, text]) => {
    const item = document.createElement('span');
    item.className = 'chart_legend_item ' + kind;
    item.textContent = text;
    legend.appendChild(item);
  });
  return legend;
}

// totals: visitas totales por día; people: personas distintas por día (o null si no hay datos)
function renderPointChart(container, totals, people, totalDays, label) {
  const { step, top } = niceScale(Math.max(...totals));
  const svg = createChartSvg(label, top, step);

  const xAt = d => CHART.l + ((d - 1) / (totalDays - 1)) * PLOT_W;
  const yAt = v => CHART.t + PLOT_H - (v / top) * PLOT_H;
  const pathOf = values => values.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i + 1)} ${yAt(v)}`).join(' ');

  for (let d = 1; d <= totalDays; d++) {
    if (d === 1 || d % 5 === 0) {
      svg.appendChild(svgEl('text', { x: xAt(d), y: CHART.h - 8, 'text-anchor': 'middle', class: 'chart_text' }, d));
    }
  }

  svg.appendChild(svgEl('path', { d: pathOf(totals), class: 'chart_line' }));
  if (people) svg.appendChild(svgEl('path', { d: pathOf(people), class: 'chart_line people' }));

  totals.forEach((v, i) => {
    const title = visitsTitle(`Día ${i + 1}`, v, people ? people[i] : null);
    const point = svgEl('circle', { cx: xAt(i + 1), cy: yAt(v), r: 3.5, class: 'chart_point' });
    point.appendChild(svgEl('title', {}, title));
    svg.appendChild(point);
    if (people) {
      const p = svgEl('circle', { cx: xAt(i + 1), cy: yAt(people[i]), r: 2.5, class: 'chart_point people' });
      p.appendChild(svgEl('title', {}, title));
      svg.appendChild(p);
    }
  });

  container.appendChild(svg);
  if (people) container.appendChild(chartLegend());
}

// Barra ancha = visitas totales; barra estrecha por dentro = personas distintas
function renderBarChart(container, totals, people, labels, highlightIndex, label) {
  const { step, top } = niceScale(Math.max(...totals));
  const svg = createChartSvg(label, top, step);

  const slot = PLOT_W / totals.length;
  const barW = slot * 0.62;
  const innerW = barW * 0.5;
  const yOf = v => CHART.t + PLOT_H - (v / top) * PLOT_H;

  totals.forEach((v, i) => {
    const x = CHART.l + slot * i + (slot - barW) / 2;
    const y = yOf(v);
    const title = visitsTitle(labels[i], v, people ? people[i] : null);

    const bar = svgEl('rect', { x, y, width: barW, height: CHART.t + PLOT_H - y, rx: 3, class: 'chart_bar' });
    bar.appendChild(svgEl('title', {}, title));
    svg.appendChild(bar);

    if (people && people[i] > 0) {
      const py = yOf(people[i]);
      const inner = svgEl('rect', { x: x + (barW - innerW) / 2, y: py, width: innerW, height: CHART.t + PLOT_H - py, rx: 2, class: 'chart_bar people' });
      inner.appendChild(svgEl('title', {}, title));
      svg.appendChild(inner);
    }

    svg.appendChild(svgEl('text', { x: x + barW / 2, y: y - 4, 'text-anchor': 'middle', class: 'chart_text chart_value' }, v));
    svg.appendChild(svgEl('text', { x: x + barW / 2, y: CHART.h - 8, 'text-anchor': 'middle', class: 'chart_text' + (i === highlightIndex ? ' current' : '') }, labels[i]));
  });

  container.appendChild(svg);
  if (people) container.appendChild(chartLegend());
}

function sum(list) {
  return list.reduce((a, b) => a + b, 0);
}

function showStatsMessage(text) {
  stats_status.textContent = text;
  stats_status.hidden = !text;
  stats_blocks.forEach(block => { block.hidden = true; });
}

function isMissingTableError(error) {
  const msg = (error && (error.message || '')) + ' ' + (error && error.code || '');
  return /does not exist|could not find|42P01|PGRST205/i.test(msg);
}

function renderProductViews(rows) {
  product_views_list.innerHTML = '';
  const number = new Intl.NumberFormat('es-ES');

  if (rows.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'product_views_empty';
    empty.textContent = 'Todavía no hay productos.';
    product_views_list.appendChild(empty);
    return;
  }

  const max = Math.max(...rows.map(r => r.views), 1);

  rows.forEach(row => {
    const item = document.createElement('li');
    item.className = 'product_views_item';

    const name = document.createElement('span');
    name.className = 'product_views_name';
    name.textContent = row.title || 'Producto sin nombre';

    const count = document.createElement('strong');
    count.className = 'product_views_count';
    count.textContent = number.format(row.views);

    const bar = document.createElement('span');
    bar.className = 'product_views_bar';
    bar.style.width = (row.views / max) * 100 + '%';

    item.appendChild(name);
    item.appendChild(count);
    item.appendChild(bar);
    product_views_list.appendChild(item);
  });
}

let statsLoad = 0;

async function loadStats() {
  if (!currentAdminUser) return;
  const mine = ++statsLoad;

  if (stats_blocks[0].hidden) showStatsMessage('Cargando estadísticas...');

  const now = new Date();
  const year = now.getFullYear();
  const currentMonth = now.getMonth();
  const today = now.getDate();
  const daysInMonth = new Date(year, currentMonth + 1, 0).getDate();

  // site_visitors_monthly (personas distintas por mes y por año) es opcional:
  // si todavía no existe, se muestran solo las visitas totales.
  const [visitsRes, viewsRes, peopleRes] = await Promise.all([
    db.from('site_visits_daily').select('day, visits, unique_visitors').gte('day', `${year}-01-01`).order('day'),
    db.from('product_view_counts').select('product_id, title, views'),
    db.from('site_visitors_monthly').select('year, month, visitors').eq('year', year)
  ]);
  if (mine !== statsLoad || !currentAdminUser) return;

  if (peopleRes.error) console.warn('Sin datos de personas por mes:', peopleRes.error.message);
  const hasPeople = !peopleRes.error;

  const error = visitsRes.error || viewsRes.error;
  if (error) {
    console.error('Error leyendo estadísticas:', error);
    showStatsMessage(isMissingTableError(error)
      ? 'Faltan las tablas de estadísticas en Supabase. Ejecuta el SQL de estadísticas y vuelve a abrir esta pestaña.'
      : 'No se pudieron cargar las estadísticas. Revisa tu conexión.');
    return;
  }

  // Visitas por día de este mes y por mes de este año
  const perDay = Array(today).fill(0);
  const peoplePerDay = Array(today).fill(0);
  const perMonth = Array(12).fill(0);
  (visitsRes.data || []).forEach(row => {
    const day = String(row.day);              // 'AAAA-MM-DD'
    const m = Number(day.slice(5, 7)) - 1;
    const d = Number(day.slice(8, 10));
    const visits = Number(row.visits) || 0;
    perMonth[m] += visits;
    if (m === currentMonth && d <= today) {
      perDay[d - 1] += visits;
      peoplePerDay[d - 1] += Number(row.unique_visitors) || 0;
    }
  });

  // Personas distintas por mes y en todo el año. No se pueden sumar las de cada día
  // (alguien que vuelve otro día contaría dos veces), por eso vienen ya calculadas.
  const peoplePerMonth = Array(12).fill(0);
  let peopleYear = 0;
  (hasPeople ? peopleRes.data || [] : []).forEach(row => {
    const visitors = Number(row.visitors) || 0;
    if (row.month === null || row.month === undefined) peopleYear = visitors;
    else peoplePerMonth[Number(row.month) - 1] = visitors;
  });

  const productRows = (viewsRes.data || [])
    .map(r => ({ title: r.title, views: Number(r.views) || 0 }))
    .sort((a, b) => b.views - a.views || String(a.title).localeCompare(String(b.title)));

  const number = new Intl.NumberFormat('es-ES');
  stats_status.textContent = '';
  stats_status.hidden = true;
  stats_blocks.forEach(block => { block.hidden = false; });

  const peopleText = n => number.format(n) + (n === 1 ? ' persona' : ' personas');

  document.getElementById('views_total').textContent = number.format(sum(perDay)) + ' visitas'
    + (hasPeople ? ' · ' + peopleText(peoplePerMonth[currentMonth]) : '');
  views_chart.innerHTML = '';
  renderPointChart(views_chart, perDay, hasPeople ? peoplePerDay : null, daysInMonth, 'Visitas a la web por día este mes');

  document.getElementById('year_total').textContent = number.format(sum(perMonth)) + ' visitas'
    + (hasPeople ? ' · ' + peopleText(peopleYear) : '') + ' en ' + year;
  months_chart.innerHTML = '';
  renderBarChart(months_chart, perMonth, hasPeople ? peoplePerMonth : null, MONTH_SHORT, currentMonth, 'Visitas a la web de cada mes del año');

  document.getElementById('product_views_total').textContent = number.format(sum(productRows.map(r => r.views))) + ' aperturas';
  renderProductViews(productRows);
}

function resetStats() {
  statsLoad++;
  views_chart.innerHTML = '';
  months_chart.innerHTML = '';
  product_views_list.innerHTML = '';
  showStatsMessage('Inicia sesión en la pestaña de usuario para ver las estadísticas.');
}

//------------------PWA------------------//
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .then(reg => console.log('PWA successfully registered', reg))
      .catch(err => console.log('Error registering PWA', err));
  });
}

//------------------ARRANQUE------------------//
initAuth();
