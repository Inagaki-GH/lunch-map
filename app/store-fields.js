const isYenAmount = (value) => Number.isSafeInteger(value) && value > 0;

export function isLunchHours(hours) {
  if (typeof hours?.schedule !== "string" || !hours.schedule.trim() || hours.schedule.length > 200 ||
      typeof hours.sourceUrl !== "string" || hours.sourceUrl.length > 2048 ||
      typeof hours.checkedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(hours.checkedOn)) return false;
  try {
    const url = new URL(hours.sourceUrl);
    const date = new Date(`${hours.checkedOn}T00:00:00Z`);
    return url.protocol === "https:" && !url.username && !url.password &&
      date.toISOString().slice(0, 10) === hours.checkedOn;
  } catch {
    return false;
  }
}

export function getStoreBudget(store) {
  return store.budget ?? { min: store.price, max: store.price };
}

export function isStoreBudget(budget) {
  return isYenAmount(budget?.min) && isYenAmount(budget?.max) && budget.min <= budget.max;
}

export function getRecommendedMenus(store) {
  return store.recommendedMenus ?? (store.recommendedMenu == null ? [] : [store.recommendedMenu]);
}

export function areRecommendedMenus(menus) {
  return Array.isArray(menus) && menus.every((menu) => menu != null &&
    typeof menu.name === "string" && Boolean(menu.name.trim()) && menu.name.length <= 80 &&
    isYenAmount(menu.price) &&
    typeof menu.description === "string" && Boolean(menu.description.trim()) && menu.description.length <= 400
  );
}

export function readStoreFields(formData) {
  const prices = formData.getAll("menuPrice");
  const descriptions = formData.getAll("menuDescription");
  const recommendedMenus = formData.getAll("menuName").flatMap((value, index) => {
    const name = value.trim();
    const price = prices[index];
    const description = descriptions[index].trim();
    return name || price || description ? [{ name, price: Number(price), description }] : [];
  });
  return {
    budget: { min: Number(formData.get("budgetMin")), max: Number(formData.get("budgetMax")) },
    recommendedMenus,
  };
}

export function initRecommendedMenuEditor(form) {
  const list = form.querySelector("[data-menu-rows]");
  const add = form.querySelector("[data-add-menu]");

  function appendMenu(menu) {
    const row = document.createElement("div");
    row.className = "menu-edit-row";
    row.innerHTML = `
      <label>名称<input name="menuName" maxlength="80"></label>
      <label>価格（円）<input name="menuPrice" type="number" min="1" step="1" inputmode="numeric"></label>
      <label class="menu-description">紹介文<textarea name="menuDescription" rows="2" maxlength="400"></textarea></label>
      <button type="button" class="outline-button">このメニューを削除</button>`;
    const name = row.querySelector('[name="menuName"]');
    name.value = menu.name ?? "";
    row.querySelector('[name="menuPrice"]').value = menu.price ?? "";
    row.querySelector('[name="menuDescription"]').value = menu.description ?? "";
    row.querySelector("button").addEventListener("click", () => {
      const next = row.nextElementSibling?.querySelector("input") ?? add;
      row.remove();
      list.dispatchEvent(new Event("input", { bubbles: true }));
      next.focus();
    });
    list.append(row);
    return name;
  }

  add.addEventListener("click", () => appendMenu({}).focus());
  return (menus = []) => {
    list.replaceChildren();
    for (const menu of menus) appendMenu(menu);
  };
}
