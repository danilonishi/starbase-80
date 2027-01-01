(() => {
	const createElement = (tag, className, text) => {
		const element = document.createElement(tag);
		if (className) element.className = className;
		if (typeof text === "string") element.textContent = text;
		return element;
	};

	const request = async (url, options = {}) => {
		const response = await fetch(url, {
			credentials: "same-origin",
			...options,
		});
		if (response.status === 401) {
			window.location.assign("/auth/login");
			throw new Error("Your session expired. Signing in again.");
		}
		if (!response.ok) {
			let message = `Request failed (${response.status}).`;
			try {
				const result = await response.json();
				if (typeof result.error === "string") message = result.error;
			} catch (parseError) {
				if (!(parseError instanceof SyntaxError)) throw parseError;
			}
			throw new Error(message);
		}
		return response;
	};

	const getIconPresentation = value => {
		let imageUrl = "";
		let materialIcon = "";
		if (value.startsWith("selfhst-")) {
			const iconName = value.slice(8).replace(/\.(svg|png)$/i, "");
			imageUrl = `https://cdn.jsdelivr.net/gh/selfhst/icons/png/${encodeURIComponent(iconName)}.png`;
		} else if (value.startsWith("mdi-")) {
			materialIcon = value.slice(4).replace(/\.svg$/i, "");
		} else if (/^[a-z0-9][a-z0-9._-]*$/i.test(value)) {
			const iconName = value.replace(/\.(svg|png|jpg)$/i, "");
			imageUrl = `https://cdn.jsdelivr.net/gh/walkxcode/dashboard-icons/png/${encodeURIComponent(iconName)}.png`;
		} else if (value.startsWith("http") || value.startsWith("/")) {
			imageUrl = value;
		}
		return { imageUrl, materialIcon };
	};

	const addIconPreview = dialog => {
		const form = dialog.querySelector("form");
		const input = form.elements.icon;
		const fileInput = form.elements.iconFile;
		const preview = dialog.querySelector("[data-icon-preview]");
		let objectUrl;
		let previewVersion = 0;

		const update = () => {
			const currentVersion = ++previewVersion;
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
				objectUrl = undefined;
			}

			const file = fileInput.files[0];
			const { imageUrl: iconUrl, materialIcon } = getIconPresentation(input.value.trim());
			const imageUrl = file ? (objectUrl = URL.createObjectURL(file)) : iconUrl;

			preview.replaceChildren();
			if (materialIcon && !file) {
				const icon = createElement("span", "h-16 w-16 bg-slate-800 dark:bg-slate-100");
				const maskUrl = `url(https://cdn.jsdelivr.net/npm/@mdi/svg@latest/svg/${encodeURIComponent(materialIcon)}.svg)`;
				icon.style.mask = `${maskUrl} center / contain no-repeat`;
				icon.style.webkitMask = `${maskUrl} center / contain no-repeat`;
				preview.append(icon);
			} else if (imageUrl) {
				const image = createElement("img", "h-16 w-16 rounded-xl object-contain");
				image.alt = "Icon preview";
				image.src = imageUrl;
				image.onerror = () => {
					if (currentVersion === previewVersion && image.isConnected) {
						preview.textContent = "Icon preview unavailable.";
					}
				};
				preview.append(image);
			}
		};

		input.addEventListener("input", update);
		fileInput.addEventListener("change", update);
		return update;
	};

	const showError = (target, error) => {
		target.textContent = error instanceof Error ? error.message : "The request could not be completed.";
		target.classList.remove("hidden");
	};

	const initialize = async () => {
		try {
			const response = await request("/api/homepage");
			const model = await response.json();
			const settings = model.settings;
			const catalog = document.querySelector("[data-homepage-categories]");
			if (!catalog) throw new Error("The homepage category list is missing.");

			const buttonClass =
				"rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700";
			const toolbar = createElement(
				"div",
				"mx-auto flex w-full max-w-xs flex-col gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg dark:border-slate-700 dark:bg-gray-900/95"
			);
			const editButton = createElement("button", buttonClass, "Edit homepage");
			editButton.type = "button";
			const controls = createElement("div", "hidden flex-col gap-2");
			const pageTitleLabel = createElement("label", "block text-sm font-medium", "Page title");
			const pageTitleInput = createElement(
				"input",
				"mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"
			);
			pageTitleInput.type = "text";
			pageTitleInput.maxLength = 80;
			pageTitleInput.required = true;
			pageTitleInput.value = settings.pageTitle;
			pageTitleLabel.append(pageTitleInput);
			const createNumberInput = (labelText, setting, maximum, minimum = 0) => {
				const label = createElement("label", "block text-sm font-medium", labelText);
				const input = createElement(
					"input",
					"mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"
				);
				input.type = "number";
				input.min = String(minimum);
				input.max = String(maximum);
				input.step = "1";
				input.required = true;
				input.value = String(settings[setting]);
				label.append(input);
				return { label, input, setting };
			};
			const widthLabel = createElement("label", "block text-sm font-medium", "Website width");
			const widthSelect = createElement(
				"select",
				"mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-600 dark:bg-gray-800 dark:text-slate-100"
			);
			widthSelect.add(new Option("Fixed width", "fixed"));
			widthSelect.add(new Option("Full width", "full"));
			widthSelect.value = settings.websiteWidth;
			widthLabel.append(widthSelect);
			const horizontalSpacing = createNumberInput("Horizontal link spacing (px)", "linkGapHorizontal", 48);
			const verticalSpacing = createNumberInput("Vertical link spacing (px)", "linkGapVertical", 48);
			const linkCardMinWidth = createNumberInput("Link box minimum width (px)", "linkCardMinWidth", 512, 160);
			const categorySpacing = createNumberInput("Category spacing (px)", "categoryGap", 96);
			const openLinksLabel = createElement(
				"label",
				"flex items-center gap-2 text-sm font-medium",
				"Open links in a new window"
			);
			const openLinksCheckbox = createElement("input");
			openLinksCheckbox.type = "checkbox";
			openLinksCheckbox.checked = settings.openLinksInNewWindow;
			openLinksLabel.prepend(openLinksCheckbox);
			const addCategoryButton = createElement("button", buttonClass, "Add category");
			addCategoryButton.type = "button";
			const addLinkButton = createElement("button", buttonClass, "Add link");
			addLinkButton.type = "button";
			const editVisualButton = createElement("button", buttonClass, "Edit Visual");
			editVisualButton.type = "button";
			editVisualButton.setAttribute("aria-expanded", "false");
			const visualSettings = createElement("div", "hidden flex-col gap-2");
			visualSettings.id = "homepage-visual-settings";
			editVisualButton.setAttribute("aria-controls", visualSettings.id);
			visualSettings.append(
				widthLabel,
				horizontalSpacing.label,
				verticalSpacing.label,
				linkCardMinWidth.label,
				categorySpacing.label
			);
			const saveButton = createElement(
				"button",
				"rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500",
				"Save changes"
			);
			saveButton.type = "button";
			const cancelButton = createElement("button", buttonClass, "Cancel editing");
			cancelButton.type = "button";
			const editError = createElement("p", "hidden text-sm text-red-600");
			editError.setAttribute("data-edit-error", "");
			editError.setAttribute("role", "alert");
			controls.append(
				pageTitleLabel,
				addCategoryButton,
				addLinkButton,
				editVisualButton,
				visualSettings,
				openLinksLabel,
				saveButton,
				cancelButton,
				editError
			);
			const pageHeading = document.querySelector("h1");
			pageTitleInput.addEventListener("input", () => {
				if (pageHeading) pageHeading.textContent = pageTitleInput.value;
				document.title = pageTitleInput.value;
			});
			toolbar.append(editButton, controls);
			const toolbarHost = document.querySelector("[data-homepage-toolbar]");
			if (toolbarHost) {
				toolbarHost.append(toolbar);
			} else {
				catalog.before(toolbar);
			}

			const categoryDialog = document.createElement("dialog");
			categoryDialog.className =
				"fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(28rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-100";
			categoryDialog.innerHTML = `
				<form class="space-y-4 p-6">
					<h2 class="text-xl font-semibold">Add a category</h2>
					<label class="block text-sm font-medium">Category name<input name="category" required maxlength="80" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<div class="flex justify-end gap-2">
						<button type="button" data-cancel class="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
						<button type="submit" class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500">Add category</button>
					</div>
				</form>`;
			document.body.append(categoryDialog);

			const linkDialog = document.createElement("dialog");
			linkDialog.className =
				"fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-100";
			linkDialog.innerHTML = `
				<form class="space-y-4 p-6">
					<h2 class="text-xl font-semibold">Add a link</h2>
					<label class="block text-sm font-medium">URL<input name="uri" type="url" required maxlength="2048" placeholder="https://" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">Category<select name="categoryId" required class="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-600 dark:bg-gray-800 dark:text-slate-100"></select></label>
					<label class="block text-sm font-medium">Name<input name="name" required maxlength="120" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">Description (optional)<input name="description" maxlength="280" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">Icon name or URL<input name="icon" maxlength="2048" placeholder="selfhst-home-assistant or mdi-home" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<a href="https://selfh.st/icons/" target="_blank" rel="noopener noreferrer" class="inline-block text-sm text-blue-600 underline dark:text-blue-400">Browse selfh.st icons</a>
					<label class="block text-sm font-medium">Or upload a PNG (max 2 MB)<input name="iconFile" type="file" accept="image/png" class="mt-1 block w-full text-sm"></label>
					<div data-icon-preview class="min-h-16 text-sm text-slate-500 dark:text-slate-400"></div>
					<p data-link-error class="hidden text-sm text-red-600" role="alert"></p>
					<div class="flex justify-end gap-2">
						<button type="button" data-cancel class="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
						<button type="submit" class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500">Add link</button>
					</div>
				</form>`;
			document.body.append(linkDialog);

			const updateIconPreview = addIconPreview(linkDialog);
			let editing = false;
			let draggedItem;
			let dropTarget;
			let suppressNextClick = false;

			const getCategory = categoryId => model.categories.find(category => category.id === categoryId);
			const getOrderedCategories = () =>
				settings.categoryOrder
					.map(id => getCategory(id))
					.filter(Boolean)
					.concat(model.categories.filter(category => !settings.categoryOrder.includes(category.id)));

			const createCategoryElement = category => {
				const element = createElement("li", "mt-12 first:mt-0 xl:first:mt-6");
				element.dataset.categoryId = category.id;
				const heading = createElement(
					"h2",
					"dark:text-slate-200 text-2xl text-slate-600 font-light py-2 px-4",
					category.category
				);
				heading.setAttribute("data-category-toggle", "");
				const grid = createElement(
					"ul",
					"grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1 lg:gap-2 lg:gap-y-4"
				);
				element.append(heading, grid);
				return element;
			};

			const updateLayoutPresentation = () => {
				const categoryElements = catalog.querySelectorAll(":scope > [data-category-id]");
				categoryElements.forEach((categoryElement, index) => {
					categoryElement.style.marginTop = index === 0 ? "" : `${settings.categoryGap}px`;
					const grid = categoryElement.querySelector(":scope > ul");
					if (grid) {
						grid.style.columnGap = `${settings.linkGapHorizontal}px`;
						grid.style.rowGap = `${settings.linkGapVertical}px`;
						grid.style.gridTemplateColumns = `repeat(auto-fill, minmax(min(100%, ${settings.linkCardMinWidth}px), 1fr))`;
					}
				});
			};

			const createServiceElement = service => {
				const item = createElement("li", "p-4");
				item.dataset.serviceId = service.id;
				const anchor = createElement("a", "flex gap-4");
				try {
					const url = new URL(service.uri);
					if (url.protocol === "http:" || url.protocol === "https:") {
						anchor.href = url.toString();
					}
				} catch {
					anchor.href = "#";
				}
				if (service.newWindow) {
					anchor.target = "_blank";
					anchor.rel = "noopener noreferrer";
				}

				if (service.icon) {
					const iconContainer = createElement("span", "shrink-0 flex");
					const iconBox = createElement(
						"span",
						"flex items-center justify-center overflow-hidden bg-contain w-16 h-16 rounded-2xl border border-black/5 shadow-sm"
					);
					const { imageUrl, materialIcon } = getIconPresentation(service.icon);
					if (materialIcon) {
						const icon = createElement("span", "h-12 w-12 bg-slate-800 dark:bg-slate-100");
						const maskUrl = `url(https://cdn.jsdelivr.net/npm/@mdi/svg@latest/svg/${encodeURIComponent(materialIcon)}.svg)`;
						icon.style.mask = `${maskUrl} center / contain no-repeat`;
						icon.style.webkitMask = `${maskUrl} center / contain no-repeat`;
						iconBox.append(icon);
					} else if (imageUrl) {
						const image = createElement("img", "h-16 w-16 object-contain");
						image.alt = "";
						image.src = imageUrl;
						iconBox.append(image);
					}
					iconContainer.append(iconBox);
					anchor.append(iconContainer);
				}

				const details = createElement("div");
				details.append(createElement("h3", "text-lg mt-1 font-semibold line-clamp-1", service.name));
				if (service.description) {
					details.append(
						createElement("p", "text-sm text-black/50 dark:text-white/50 line-clamp-1", service.description)
					);
				}
				anchor.append(details);
				item.append(anchor);
				return item;
			};

			const addRemoveCategoryButton = categoryElement => {
				const category = getCategory(categoryElement.dataset.categoryId);
				if (!category || category.isDefault || categoryElement.querySelector("[data-remove-category]")) return;
				const remove = createElement(
					"button",
					"mb-2 ml-4 rounded-lg px-3 py-1 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950",
					"Remove category"
				);
				remove.type = "button";
				remove.setAttribute("data-remove-category", "");
				remove.setAttribute("data-item-action", "");
				remove.addEventListener("click", () => {
					try {
						removeCategory(category.id);
					} catch (error) {
						showError(editError, error);
					}
				});
				categoryElement.querySelector(":scope > h2").after(remove);
			};

			const addRemoveServiceButton = serviceElement => {
				const serviceId = serviceElement.dataset.serviceId;
				const category = model.categories.find(item => item.services.some(service => service.id === serviceId));
				const service = category?.services.find(item => item.id === serviceId);
				if (!service || service.isDefault || serviceElement.querySelector("[data-remove-service]")) return;

				const remove = createElement(
					"button",
					"mb-2 ml-4 rounded-lg px-3 py-1 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950",
					"Remove link"
				);
				remove.type = "button";
				remove.setAttribute("data-remove-service", "");
				remove.setAttribute("data-item-action", "");
				remove.addEventListener("click", () => {
					try {
						removeCustomService(service.id);
					} catch (error) {
						showError(editError, error);
					}
				});
				serviceElement.append(remove);
			};

			const setEditingState = () => {
				for (const categoryElement of catalog.querySelectorAll("[data-category-id]")) {
					categoryElement.draggable = editing;
					categoryElement.classList.toggle("cursor-grab", editing);
					categoryElement.title = editing ? "Drag to reorder; click the category name to hide or restore it" : "";
					categoryElement
						.querySelector(":scope > h2")
						?.classList.toggle("cursor-pointer", editing);
					const removeButton = categoryElement.querySelector("[data-remove-category]");
					if (editing) {
						addRemoveCategoryButton(categoryElement);
					} else {
						removeButton?.remove();
					}
					const categoryActions = ensureMobileCategoryActions(categoryElement);
					categoryActions.classList.toggle("hidden", !editing);
					categoryActions.classList.toggle("flex", editing);
					const categoryIndex = settings.categoryOrder.indexOf(categoryElement.dataset.categoryId);
					categoryActions.querySelector("[data-move-category-up]").disabled = categoryIndex <= 0;
					categoryActions.querySelector("[data-move-category-down]").disabled =
						categoryIndex < 0 || categoryIndex >= settings.categoryOrder.length - 1;

					for (const serviceElement of categoryElement.querySelectorAll("[data-service-id]")) {
						serviceElement.draggable = editing;
						serviceElement.classList.toggle("cursor-grab", editing);
						serviceElement.title = editing ? "Drag to reorder or move; click to hide or restore" : "";
						const removeButton = serviceElement.querySelector("[data-remove-service]");
						if (editing) {
							addRemoveServiceButton(serviceElement);
						} else {
							removeButton?.remove();
						}
						const itemActions = ensureMobileServiceActions(serviceElement);
						itemActions.classList.toggle("hidden", !editing);
						itemActions.classList.toggle("flex", editing);
						updateMobileServiceActions(serviceElement, itemActions);
					}
				}
				updateServicePresentation();
				updateCategoryPresentation();
				updateLayoutPresentation();
			};

			const removeCategory = categoryId => {
				const category = getCategory(categoryId);
				if (!category || category.isDefault) return;
				const categoryElement = catalog.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`);
				const sourceOrder = settings.serviceOrder[categoryId];
				if (!categoryElement || !sourceOrder) throw new Error("The category data could not be found.");

				for (const service of [...category.services]) {
					const serviceElement = [...categoryElement.querySelectorAll("[data-service-id]")].find(
						element => element.dataset.serviceId === service.id
					);
					const orderIndex = sourceOrder.indexOf(service.id);
					if (orderIndex < 0) throw new Error("The link order could not be found.");
					sourceOrder.splice(orderIndex, 1);
					if (service.isDefault) {
						const baseCategory = getCategory(service.baseCategoryId);
						if (!baseCategory) throw new Error("The original category for a default link is missing.");
						if (settings.defaultServiceCategories[service.id] === categoryId) {
							delete settings.defaultServiceCategories[service.id];
						}
						settings.serviceOrder[baseCategory.id] ||= [];
						settings.serviceOrder[baseCategory.id].push(service.id);
						baseCategory.services.push(service);
						const baseElement = catalog.querySelector(`[data-category-id="${CSS.escape(baseCategory.id)}"]`);
						if (!baseElement) throw new Error("The original category for a default link is missing.");
						const baseGrid = baseElement.querySelector(":scope > ul");
						if (!baseGrid) throw new Error("The original category link list is missing.");
						if (serviceElement) baseGrid.append(serviceElement);
					} else {
						settings.customServices[categoryId] = (settings.customServices[categoryId] || []).filter(
							item => item.id !== service.id
						);
						settings.hiddenCustomServiceIds = settings.hiddenCustomServiceIds.filter(
							id => id !== service.id
						);
						serviceElement?.remove();
					}
				}

				settings.customCategories = settings.customCategories.filter(item => item.id !== categoryId);
				settings.hiddenCategoryIds = settings.hiddenCategoryIds.filter(id => id !== categoryId);
				delete settings.customServices[categoryId];
				delete settings.serviceOrder[categoryId];
				settings.categoryOrder = settings.categoryOrder.filter(id => id !== categoryId);
				model.categories = model.categories.filter(item => item.id !== categoryId);
				categoryElement.remove();
				setEditingState();
			};

			const removeCustomService = serviceId => {
				const category = model.categories.find(item => item.services.some(service => service.id === serviceId));
				const service = category?.services.find(item => item.id === serviceId);
				if (!category || !service || service.isDefault) return;

				const categoryElement = catalog.querySelector(`[data-category-id="${CSS.escape(category.id)}"]`);
				const serviceElement = categoryElement?.querySelector(`[data-service-id="${CSS.escape(serviceId)}"]`);
				const sourceOrder = settings.serviceOrder[category.id];
				const customServices = settings.customServices[category.id];
				if (!serviceElement || !sourceOrder || !customServices?.some(item => item.id === serviceId)) {
					throw new Error("The custom link could not be found.");
				}
				const orderIndex = sourceOrder.indexOf(serviceId);
				if (orderIndex < 0) throw new Error("The link order could not be found.");

				sourceOrder.splice(orderIndex, 1);
				settings.customServices[category.id] = customServices.filter(item => item.id !== serviceId);
				settings.hiddenCustomServiceIds = settings.hiddenCustomServiceIds.filter(id => id !== serviceId);
				category.services = category.services.filter(item => item.id !== serviceId);
				serviceElement.remove();
				setEditingState();
			};

			const moveService = (serviceId, sourceCategoryId, targetCategoryId, targetServiceId) => {
				const sourceCategory = getCategory(sourceCategoryId);
				const targetCategory = getCategory(targetCategoryId);
				if (!sourceCategory || !targetCategory) throw new Error("The target category could not be found.");
				const serviceIndex = sourceCategory.services.findIndex(service => service.id === serviceId);
				if (serviceIndex < 0) throw new Error("The link could not be found in its source category.");
				const service = sourceCategory.services[serviceIndex];
				const sourceOrder = settings.serviceOrder[sourceCategoryId];
				const targetOrder = settings.serviceOrder[targetCategoryId];
				if (!sourceOrder || !targetOrder) throw new Error("The category link order could not be found.");
				const sourceIndex = sourceOrder.indexOf(serviceId);
				if (sourceIndex < 0) throw new Error("The link order could not be found.");
				const targetIndex = targetServiceId ? targetOrder.indexOf(targetServiceId) : targetOrder.length;
				if (targetIndex < 0) throw new Error("The drop target could not be found in its category.");
				const customServices = settings.customServices[sourceCategoryId] || [];
				const customServiceIndex = service.isDefault
					? -1
					: customServices.findIndex(item => item.id === serviceId);
				if (sourceCategoryId !== targetCategoryId && !service.isDefault && customServiceIndex < 0) {
					throw new Error("The custom link could not be found.");
				}

				sourceOrder.splice(sourceIndex, 1);
				targetOrder.splice(targetIndex, 0, serviceId);
				settings.serviceOrder[sourceCategoryId] = sourceOrder;
				settings.serviceOrder[targetCategoryId] = targetOrder;

				if (sourceCategoryId !== targetCategoryId) {
					if (service.isDefault) {
						if (targetCategoryId === service.baseCategoryId) {
							delete settings.defaultServiceCategories[service.id];
						} else {
							settings.defaultServiceCategories[service.id] = targetCategoryId;
						}
					} else {
						const [customService] = settings.customServices[sourceCategoryId].splice(customServiceIndex, 1);
						settings.customServices[targetCategoryId] ||= [];
						settings.customServices[targetCategoryId].push(customService);
					}
					sourceCategory.services.splice(serviceIndex, 1);
					targetCategory.services.push(service);
				}
			};

			const moveCategory = (categoryId, targetCategoryId) => {
				const sourceIndex = settings.categoryOrder.indexOf(categoryId);
				const targetIndex = settings.categoryOrder.indexOf(targetCategoryId);
				if (sourceIndex < 0 || targetIndex < 0) throw new Error("The category order could not be found.");
				if (sourceIndex === targetIndex) return;
				settings.categoryOrder.splice(sourceIndex, 1);
				settings.categoryOrder.splice(targetIndex, 0, categoryId);
				syncCategoryDom();
				setEditingState();
			};

			const syncCategoryDom = () => {
				for (const categoryId of settings.categoryOrder) {
					const categoryElement = catalog.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`);
					if (!categoryElement) throw new Error("A category in the saved order is missing.");
					catalog.append(categoryElement);
				}
			};

			const syncServiceDom = categoryId => {
				const categoryElement = catalog.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`);
				const grid = categoryElement?.querySelector(":scope > ul");
				if (!grid) throw new Error("The category link list is missing.");
				for (const serviceId of settings.serviceOrder[categoryId] || []) {
					const serviceElement = [...grid.children].find(element => element.dataset.serviceId === serviceId);
					if (serviceElement) grid.append(serviceElement);
				}
			};

			const createMoveButton = (text, label) => {
				const button = createElement(
					"button",
					"rounded-lg border border-slate-300 px-2 py-1 text-sm hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800",
					text
				);
				button.type = "button";
				button.dataset.itemAction = "";
				button.setAttribute("aria-label", label);
				return button;
			};

			const moveServiceByStep = (serviceElement, direction) => {
				const grid = serviceElement.parentElement;
				const items = [...grid.children].filter(element => element.hasAttribute("data-service-id"));
				const index = items.indexOf(serviceElement);
				const target = items[index + direction];
				if (!target) return;
				const categoryId = serviceElement.closest("[data-category-id]")?.dataset.categoryId;
				if (!categoryId) throw new Error("The link category could not be found.");
				moveService(serviceElement.dataset.serviceId, categoryId, categoryId, target.dataset.serviceId);
				syncServiceDom(categoryId);
				setEditingState();
			};

			const ensureMobileCategoryActions = categoryElement => {
				let actions = categoryElement.querySelector("[data-mobile-category-actions]");
				if (actions) return actions;
				actions = createElement("div", "hidden sm:hidden items-center gap-2 px-4 pb-2");
				actions.setAttribute("data-mobile-category-actions", "");
				const categoryId = categoryElement.dataset.categoryId;
				const up = createMoveButton("↑", "Move category up");
				up.dataset.moveCategoryUp = "";
				up.addEventListener("click", () => {
					const index = settings.categoryOrder.indexOf(categoryId);
					if (index <= 0) return;
					try {
						moveCategory(categoryId, settings.categoryOrder[index - 1]);
					} catch (error) {
						showError(editError, error);
					}
				});
				const down = createMoveButton("↓", "Move category down");
				down.dataset.moveCategoryDown = "";
				down.addEventListener("click", () => {
					const index = settings.categoryOrder.indexOf(categoryId);
					if (index >= 0 && index < settings.categoryOrder.length - 1) {
						try {
							moveCategory(categoryId, settings.categoryOrder[index + 1]);
						} catch (error) {
							showError(editError, error);
						}
					}
				});
				const toggleHidden = createMoveButton("Hide", "Hide category");
				toggleHidden.dataset.toggleCategoryHidden = "";
				toggleHidden.addEventListener("click", () => toggleCategoryVisibility(categoryId));
				actions.append(up, down, toggleHidden);
				const heading = categoryElement.querySelector(":scope > h2");
				if (!heading) throw new Error("The category heading is missing.");
				heading.after(actions);
				return actions;
			};

			const ensureMobileServiceActions = serviceElement => {
				let actions = serviceElement.querySelector("[data-mobile-service-actions]");
				if (actions) return actions;
				actions = createElement("div", "hidden sm:hidden flex-wrap items-center gap-2 pt-2");
				actions.setAttribute("data-mobile-service-actions", "");
				const up = createMoveButton("↑", "Move link up");
				up.dataset.moveServiceUp = "";
				up.addEventListener("click", () => {
					try {
						moveServiceByStep(serviceElement, -1);
					} catch (error) {
						showError(editError, error);
					}
				});
				const down = createMoveButton("↓", "Move link down");
				down.dataset.moveServiceDown = "";
				down.addEventListener("click", () => {
					try {
						moveServiceByStep(serviceElement, 1);
					} catch (error) {
						showError(editError, error);
					}
				});
				const categorySelect = createElement(
					"select",
					"max-w-40 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 dark:border-slate-600 dark:bg-gray-800 dark:text-slate-100"
				);
				categorySelect.dataset.itemAction = "";
				categorySelect.setAttribute("aria-label", "Move link to category");
				categorySelect.addEventListener("change", () => {
					const sourceCategoryId = serviceElement.closest("[data-category-id]")?.dataset.categoryId;
					const targetCategoryId = categorySelect.value;
					if (!sourceCategoryId || sourceCategoryId === targetCategoryId) return;
					try {
						const targetCategoryElement = catalog.querySelector(
							`[data-category-id="${CSS.escape(targetCategoryId)}"]`
						);
						const targetGrid = targetCategoryElement?.querySelector(":scope > ul");
						if (!targetGrid) throw new Error("The target category link list is missing.");
						moveService(serviceElement.dataset.serviceId, sourceCategoryId, targetCategoryId);
						targetGrid.append(serviceElement);
						syncServiceDom(sourceCategoryId);
						syncServiceDom(targetCategoryId);
						setEditingState();
					} catch (error) {
						showError(editError, error);
						setEditingState();
					}
				});
				actions.append(up, down, categorySelect);
				serviceElement.append(actions);
				return actions;
			};

			const updateMobileServiceActions = (serviceElement, actions) => {
				const categoryId = serviceElement.closest("[data-category-id]")?.dataset.categoryId;
				if (!categoryId) return;
				const grid = serviceElement.parentElement;
				const items = [...grid.children].filter(element => element.hasAttribute("data-service-id"));
				const index = items.indexOf(serviceElement);
				actions.querySelector("[data-move-service-up]").disabled = index <= 0;
				actions.querySelector("[data-move-service-down]").disabled = index < 0 || index >= items.length - 1;
				const categorySelect = actions.querySelector("select");
				categorySelect.replaceChildren();
				for (const category of getOrderedCategories()) {
					const option = createElement("option", "", category.category);
					option.value = category.id;
					categorySelect.append(option);
				}
				categorySelect.value = categoryId;
			};

			const updateServicePresentation = () => {
				for (const serviceElement of catalog.querySelectorAll("[data-service-id]")) {
					const serviceId = serviceElement.dataset.serviceId;
					let service;
					for (const category of model.categories) {
						service = category.services.find(item => item.id === serviceId);
						if (service) break;
					}
					const hidden = service?.isDefault
						? settings.hiddenDefaultServiceIds.includes(serviceId)
						: settings.hiddenCustomServiceIds.includes(serviceId);
					serviceElement.classList.toggle("hidden", hidden && !editing);
					serviceElement.classList.toggle("opacity-50", editing && hidden);
				}
			};

			const updateCategoryPresentation = () => {
				for (const categoryElement of catalog.querySelectorAll("[data-category-id]")) {
					const categoryId = categoryElement.dataset.categoryId;
					const hidden = settings.hiddenCategoryIds.includes(categoryId);
					categoryElement.classList.toggle("hidden", hidden && !editing);
					categoryElement.classList.toggle("opacity-50", hidden && editing);
					const toggleHidden = categoryElement.querySelector("[data-toggle-category-hidden]");
					if (toggleHidden) {
						const label = hidden ? "Restore" : "Hide";
						const name = categoryElement.querySelector(":scope > h2")?.textContent || "category";
						toggleHidden.textContent = label;
						toggleHidden.setAttribute("aria-label", `${label} category ${name}`);
					}
				}
			};

			const toggleCategoryVisibility = categoryId => {
				if (settings.hiddenCategoryIds.includes(categoryId)) {
					settings.hiddenCategoryIds = settings.hiddenCategoryIds.filter(id => id !== categoryId);
				} else {
					settings.hiddenCategoryIds.push(categoryId);
				}
				updateCategoryPresentation();
			};

			const openLinkDialog = () => {
				const form = linkDialog.querySelector("form");
				form.reset();
				form.elements.icon.value = "selfhst-homepage";
				const categorySelect = form.elements.categoryId;
				categorySelect.replaceChildren();
				for (const category of getOrderedCategories()) {
					const option = createElement("option", "", category.category);
					option.value = category.id;
					categorySelect.append(option);
				}
				const error = linkDialog.querySelector("[data-link-error]");
				error.classList.add("hidden");
				if (categorySelect.options.length === 0) {
					showError(error, new Error("Add a category before adding a link."));
					form.querySelector('button[type="submit"]').disabled = true;
				} else {
					form.querySelector('button[type="submit"]').disabled = false;
				}
				updateIconPreview();
				linkDialog.showModal();
			};

			editButton.addEventListener("click", () => {
				if (editing) return;
				editing = true;
				editButton.classList.add("hidden");
				controls.classList.remove("hidden");
				controls.classList.add("flex");
				setEditingState();
			});
			widthSelect.addEventListener("change", () => {
				settings.websiteWidth = widthSelect.value;
				const pageWrapper = document.querySelector("[data-homepage-width]");
				if (!pageWrapper) throw new Error("The homepage width control is missing.");
				pageWrapper.classList.toggle("max-w-none", settings.websiteWidth === "full");
				pageWrapper.classList.toggle("max-w-(--breakpoint-2xl)", settings.websiteWidth === "fixed");
				updateLayoutPresentation();
			});
			for (const spacing of [horizontalSpacing, verticalSpacing, linkCardMinWidth, categorySpacing]) {
				spacing.input.addEventListener("input", () => {
					const value = Number(spacing.input.value);
					if (
						spacing.input.value === "" ||
						!Number.isInteger(value) ||
						value < Number(spacing.input.min) ||
						value > Number(spacing.input.max)
					) {
						return;
					}
					settings[spacing.setting] = value;
					updateLayoutPresentation();
				});
			}
			editVisualButton.addEventListener("click", () => {
				const expanded = visualSettings.classList.toggle("hidden") === false;
				visualSettings.classList.toggle("flex", expanded);
				editVisualButton.setAttribute("aria-expanded", String(expanded));
			});
			openLinksCheckbox.addEventListener("change", () => {
				settings.openLinksInNewWindow = openLinksCheckbox.checked;
				for (const service of model.categories.flatMap(category => category.services)) {
					service.newWindow = settings.openLinksInNewWindow;
				}
				for (const serviceElement of catalog.querySelectorAll("[data-service-id]")) {
					const service = model.categories.flatMap(category => category.services).find(
						item => item.id === serviceElement.dataset.serviceId
					);
					const anchor = serviceElement.querySelector("a");
					if (!anchor || !service) continue;
					if (settings.openLinksInNewWindow) {
						anchor.target = "_blank";
						anchor.rel = "noopener noreferrer";
					} else {
						anchor.removeAttribute("target");
						anchor.removeAttribute("rel");
					}
				}
			});
			addCategoryButton.addEventListener("click", () => {
				categoryDialog.querySelector("form").reset();
				categoryDialog.showModal();
			});
			addLinkButton.addEventListener("click", openLinkDialog);
			saveButton.addEventListener("click", async () => {
				editError.classList.add("hidden");
				saveButton.disabled = true;
				try {
					const pageTitle = pageTitleInput.value.trim();
					if (!pageTitle) throw new Error("Page title cannot be empty.");
					for (const spacing of [horizontalSpacing, verticalSpacing, linkCardMinWidth, categorySpacing]) {
						if (!spacing.input.reportValidity()) {
							throw new Error(`${spacing.label.textContent} is invalid.`);
						}
					}
					const settingsToSave = JSON.parse(JSON.stringify(settings));
					settingsToSave.pageTitle = pageTitle;
					await request("/api/homepage", {
						method: "PUT",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(settingsToSave),
					});
					window.location.reload();
				} catch (error) {
					showError(editError, error);
					saveButton.disabled = false;
				}
			});
			cancelButton.addEventListener("click", () => window.location.reload());

			catalog.addEventListener("click", event => {
				if (!editing || !(event.target instanceof Element)) return;
				if (event.target.closest("[data-item-action]")) return;
				const serviceElement = event.target.closest("[data-service-id]");
				if (serviceElement) {
					event.preventDefault();
					if (suppressNextClick) {
						suppressNextClick = false;
						return;
					}

					const serviceId = serviceElement.dataset.serviceId;
					let service;
					for (const category of model.categories) {
						service = category.services.find(item => item.id === serviceId);
						if (service) break;
					}
					if (!service) {
						showError(editError, new Error("The selected link could not be found."));
						return;
					}
					if (service.isDefault) {
						if (service.defaultHidden) return;
						const hidden = settings.hiddenDefaultServiceIds;
						if (hidden.includes(serviceId)) {
							settings.hiddenDefaultServiceIds = hidden.filter(id => id !== serviceId);
						} else {
							hidden.push(serviceId);
						}
					} else {
						const hidden = settings.hiddenCustomServiceIds;
						if (hidden.includes(serviceId)) {
							settings.hiddenCustomServiceIds = hidden.filter(id => id !== serviceId);
						} else {
							hidden.push(serviceId);
						}
					}
					updateServicePresentation();
					return;
				}

				const categoryTitle = event.target.closest("[data-category-toggle]");
				const categoryElement = categoryTitle?.closest("[data-category-id]");
				const categoryId = categoryElement?.dataset.categoryId;
				if (!categoryId) return;
				event.preventDefault();
				if (suppressNextClick) {
					suppressNextClick = false;
					return;
				}
				toggleCategoryVisibility(categoryId);
			});
			catalog.addEventListener("dragstart", event => {
				if (!editing || !(event.target instanceof Element)) return;
				const serviceElement = event.target.closest("[data-service-id]");
				if (serviceElement) {
					const categoryElement = serviceElement.closest("[data-category-id]");
					draggedItem = {
						type: "service",
						id: serviceElement.dataset.serviceId,
						categoryId: categoryElement?.dataset.categoryId,
						element: serviceElement,
					};
				} else {
					const categoryElement = event.target.closest("[data-category-id]");
					if (!categoryElement) return;
					draggedItem = {
						type: "category",
						id: categoryElement.dataset.categoryId,
						element: categoryElement,
					};
				}
				draggedItem.element.classList.add("opacity-50");
				suppressNextClick = true;
				event.dataTransfer?.setData("text/plain", draggedItem.id);
				if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
			});
			catalog.addEventListener("dragover", event => {
				if (!draggedItem || !(event.target instanceof Element)) return;
				const categoryElement = event.target.closest("[data-category-id]");
				const serviceElement = event.target.closest("[data-service-id]");
				if (!categoryElement || categoryElement.dataset.categoryId === draggedItem.id) return;
				if (draggedItem.type === "service" && serviceElement?.dataset.serviceId === draggedItem.id) return;
				event.preventDefault();
				if (dropTarget && dropTarget !== (serviceElement || categoryElement)) {
					dropTarget.classList.remove("ring-2", "ring-blue-500");
				}
				dropTarget = serviceElement || categoryElement;
				dropTarget.classList.add("ring-2", "ring-blue-500");
				if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
			});
			catalog.addEventListener("drop", event => {
				if (!draggedItem || !(event.target instanceof Element)) return;
				const targetCategoryElement = event.target.closest("[data-category-id]");
				if (!targetCategoryElement) return;
				event.preventDefault();
				try {
					if (draggedItem.type === "category") {
						const targetCategoryId = targetCategoryElement.dataset.categoryId;
						if (targetCategoryId !== draggedItem.id) moveCategory(draggedItem.id, targetCategoryId);
					} else {
						const targetServiceElement = event.target.closest("[data-service-id]");
						if (targetServiceElement?.dataset.serviceId === draggedItem.id) return;
						const targetServiceId = targetServiceElement?.dataset.serviceId;
						const sourceCategoryId = draggedItem.categoryId;
						const targetCategoryId = targetCategoryElement.dataset.categoryId;
						const targetGrid = targetCategoryElement.querySelector(":scope > ul");
						if (!targetGrid) throw new Error("The target category link list is missing.");
						moveService(draggedItem.id, sourceCategoryId, targetCategoryId, targetServiceId);
						if (sourceCategoryId !== targetCategoryId) targetGrid.append(draggedItem.element);
						syncServiceDom(sourceCategoryId);
						if (sourceCategoryId !== targetCategoryId) syncServiceDom(targetCategoryId);
					}
					editError.classList.add("hidden");
				} catch (error) {
					showError(editError, error);
				}
			});
			catalog.addEventListener("dragend", () => {
				draggedItem?.element.classList.remove("opacity-50");
				dropTarget?.classList.remove("ring-2", "ring-blue-500");
				draggedItem = undefined;
				dropTarget = undefined;
				updateServicePresentation();
				updateCategoryPresentation();
				setTimeout(() => {
					suppressNextClick = false;
				}, 0);
			});

			categoryDialog.querySelector("form").addEventListener("submit", event => {
				event.preventDefault();
				const categoryName = categoryDialog.querySelector("input[name=category]").value.trim();
				if (!categoryName) return;
				const id = `custom-category-${crypto.randomUUID()}`;
				const category = { id, category: categoryName, isDefault: false, services: [] };
				settings.customCategories.push({ id, category: categoryName });
				settings.customServices[id] = [];
				settings.serviceOrder[id] = [];
				settings.categoryOrder.push(id);
				model.categories.push(category);
				const categoryElement = createCategoryElement(category);
				catalog.append(categoryElement);
				setEditingState();
				categoryDialog.close();
			});

			linkDialog.querySelector("form").addEventListener("submit", async event => {
				event.preventDefault();
				const form = event.currentTarget;
				const linkError = linkDialog.querySelector("[data-link-error]");
				linkError.classList.add("hidden");
				try {
					const formData = new FormData(form);
					const categoryId = String(formData.get("categoryId") || "");
					const category = getCategory(categoryId);
					if (!category) throw new Error("Choose a category for the link.");
					let icon = String(formData.get("icon") || "").trim();
					const file = formData.get("iconFile");
					if (file instanceof File && file.size > 0) {
						const upload = await request("/api/icons", {
							method: "POST",
							headers: { "Content-Type": "image/png" },
							body: file,
						});
						icon = (await upload.json()).icon;
					}

					const service = {
						id: `custom-service-${crypto.randomUUID()}`,
						name: String(formData.get("name") || "").trim(),
						uri: String(formData.get("uri") || "").trim(),
						newWindow: settings.openLinksInNewWindow,
					};
					const description = String(formData.get("description") || "").trim();
					if (description) service.description = description;
					if (icon) service.icon = icon;

					settings.customServices[categoryId] ||= [];
					settings.customServices[categoryId].push(service);
					settings.serviceOrder[categoryId] ||= [];
					settings.serviceOrder[categoryId].push(service.id);
					category.services.push({ ...service, isDefault: false });
					const categoryElement = catalog.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`);
					categoryElement.querySelector(":scope > ul").append(createServiceElement(service));
					setEditingState();
					linkDialog.close();
				} catch (reason) {
					showError(linkError, reason);
				}
			});

			for (const dialog of [linkDialog, categoryDialog]) {
				dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
			}

			setEditingState();
		} catch (error) {
			if (error instanceof Error && error.message.startsWith("Your session expired.")) return;
			console.error("Could not load homepage settings:", error);
			const message = createElement(
				"p",
				"fixed bottom-4 right-4 z-50 rounded-lg bg-red-700 px-4 py-3 text-sm text-white shadow-lg",
				error instanceof Error ? error.message : "Could not load your homepage settings."
			);
			message.setAttribute("role", "alert");
			document.body.append(message);
		}
	};

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", initialize, { once: true });
	} else {
		void initialize();
	}
})();
