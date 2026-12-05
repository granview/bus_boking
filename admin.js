if (!document.getElementById("reservePopup") || !document.getElementById("adminDate")) {
    throw new Error("Admin page required");
}

// ── FIREBASE CONFIG ──
window.addEventListener("touchcancel", () => {
    dragBooking = null;

    if (touchDraggingEl) {
        touchDraggingEl.classList.remove("dragging");
        touchDraggingEl = null;
    }

    clearDragOverCells();
});

let fullCarMap = {};
let originalTime = "";
let dragBooking = null;
let pendingTargetTime = null;
let pendingTargetCar = null;
let touchDraggingEl = null;
let loadReservationsRequestId = 0;

let pendingActionType = null; // 'delete_form', 'delete_quick', 'move'
let pendingItemData = null;


function clearDragOverCells() {
    document.querySelectorAll(".car-cell-box")
        .forEach(td => td.classList.remove("drag-over"));
}

function isInactiveBooking(item) {
    return (
        item.archived ||
        item.status === "canceled" ||
        item.status === "moved"
    );
}

const firebaseConfig = {
    apiKey: "AIzaSyDppkqjWkRyL_JYFrHF7MWvTFAACwgxU-c",
    authDomain: "bus-boking-283a9.firebaseapp.com",
    databaseURL: "https://bus-boking-283a9-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "bus-boking-283a9",
    storageBucket: "bus-boking-283a9.firebasestorage.app",
    messagingSenderId: "536319278949",
    appId: "1:536319278949:web:3bf4ce8021e2b326086b8c"
};

if (window.firebase && (!firebase.apps || firebase.apps.length === 0)) {
    firebase.initializeApp(firebaseConfig);
}

const db = window.firebase ? firebase.database() : null;

function ensureDbReady() {
    if (!db) {
        showToast("Firebase が未接続です");
        return false;
    }
    return true;
}

function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <span>${message}</span>
        <button class="toast-close">&times;</button>
    `;
    let container = document.getElementById("toastContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        document.body.appendChild(container);
    }
    container.appendChild(toast);
    // ensure a layout/repaint before triggering animation
    requestAnimationFrame(() => toast.classList.add("show"));
    const closeToast = () => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 300);
    };
    const closeBtn = toast.querySelector(".toast-close");
    if (closeBtn) closeBtn.addEventListener("click", closeToast);
    setTimeout(closeToast, 3000);
}

// Custom confirm modal that returns a Promise<boolean>
function showConfirm(message) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';
        overlay.innerHTML = `
      <div class="confirm-modal">
        <p class="confirm-message">${message}</p>
        <div class="confirm-actions">
          <button class="confirm-ok">OK</button>
          <button class="confirm-cancel">キャンセル</button>
        </div>
      </div>
    `;
        document.body.appendChild(overlay);
        const clean = (val) => {
            overlay.remove();
            resolve(val);
        };
        overlay.querySelector('.confirm-ok').addEventListener('click', () => clean(true));
        overlay.querySelector('.confirm-cancel').addEventListener('click', () => clean(false));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) clean(false); });
    });
}

// Custom select modal that returns selected value (or null if cancelled)
function showSelect(message, options = []) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';
        const buttonsHtml = options.map(opt => `<button class="select-option" data-value="${opt.value}">${opt.label}</button>`).join('');
        overlay.innerHTML = `
            <div class="confirm-modal">
                <p class="confirm-message">${message}</p>
                <div class="select-options">${buttonsHtml}</div>
                <div style="margin-top:12px"><button class="confirm-cancel">キャンセル</button></div>
            </div>
        `;
        document.body.appendChild(overlay);

        const clean = (val) => {
            overlay.remove();
            resolve(val);
        };

        overlay.querySelectorAll('.select-option').forEach(btn => {
            btn.addEventListener('click', () => clean(btn.dataset.value));
        });

        overlay.querySelector('.confirm-cancel').addEventListener('click', () => clean(null));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) clean(null); });
    });
}

// ── ELEMENTS ──
document.querySelectorAll(".reserve-btn")
    .forEach(btn => {
        const existingFullBtn = btn.parentElement.querySelector(`.full-btn[data-time="${btn.dataset.time}"][data-car="${btn.dataset.car}"]`);
        if (existingFullBtn) {
            return;
        }

        const fullBtn =
            document.createElement("a");

        fullBtn.className = "full-btn";
        fullBtn.href = "#";

        fullBtn.dataset.time =
            btn.dataset.time;

        fullBtn.dataset.car =
            btn.dataset.car;

        fullBtn.textContent = "満車";

        btn.insertAdjacentElement(
            "afterend",
            fullBtn
        );

    });
document.addEventListener("click", async (e) => {

    const btn = e.target.closest(".full-btn");

    if (!btn) return;
    if (!adminDate || !adminDate.value) return;
    if (!ensureDbReady()) return;

    const time = btn.dataset.time;
    const car = btn.dataset.car;

    const ref = db.ref(
        `fullCars/${adminDate.value}/${time}_${car}`
    );

    try {

        const snap = await ref.get();

        // Đang FULL -> TẮT FULL
        if (snap.exists()) {

            const ok = await showConfirm(
                `${time} ${car}\n\n満車を解除しますか？`
            );

            if (!ok) return;

            await ref.remove();

        }

        // Chưa FULL -> BẬT FULL
        else {

            const ok = await showConfirm(
                `${time} ${car}\n\n満車にしますか？`
            );

            if (!ok) return;

            await ref.set({
                time,
                car,
                full: true,
                updatedAt: Date.now()
            });

        }

        loadReservations();

    } catch (err) {

        console.error(err);
        showToast("保存失敗");

    }

});
const popup = document.getElementById("reservePopup");
const closePopup = document.getElementById("closePopup");
const deleteBtn = document.getElementById("deleteBtn");
const reserveForm = document.getElementById("reserveForm");
const adminDate = document.getElementById("adminDate");
const prevDayBtn = document.getElementById("prevDay");
const nextDayBtn = document.getElementById("nextDay");
const updateBtn = document.getElementById("updateBtn");
const bookingTime = document.getElementById("bookingTime");
const groupIcon =
    document.getElementById("groupIcon");
const existingGroupsSelect = document.getElementById("existingGroupsSelect");
let globalCurrentData = {};
const pageEarlyView = document.getElementById("pageEarlyView");
const pageLateView = document.getElementById("pageLateView");

// Password handling removed

// Form fields
const inputRoom = document.getElementById("inputRoom");
const inputName = document.getElementById("inputName");
inputName.setAttribute("lang", "ja");
inputName.setAttribute("inputmode", "kana");
inputName.setAttribute("autocomplete", "off");
inputName.setAttribute("autocapitalize", "off");
const inputNote = document.getElementById("inputNote");
const selAdults = document.getElementById("selAdults");
const selSoinet = document.getElementById("selSoinet");
const btnSeatAri = document.getElementById("btnSeatAri");
const btnSeatNashi = document.getElementById("btnSeatNashi");
const stayToggle = document.getElementById("stayToggle");
const lugTokudai = document.getElementById("lugTokudai");
const lugLarge = document.getElementById("lugLarge");
const lugMedium = document.getElementById("lugMedium");
const lugSmall = document.getElementById("lugSmall");
const searchInput = document.getElementById("searchInput");

const allBookingsPopup =
    document.getElementById("allBookingsPopup");

const allBookingsList =
    document.getElementById("allBookingsList");

const closeAllBookingsBtn =
    document.getElementById("closeAllBookingsBtn");

let currentReservationRef = null;
let soinetSeatStatus = "";
let stayActive = false;
let isComposingGuestName = false;

const guestNameAllowedPattern =
    /^[A-Za-z\u3040-\u309F\u30A0-\u30FF\uFF66-\uFF9F\u0020\u3000.'’\-・]*$/u;

function hiraganaToKatakana(value) {
    return value.replace(/[\u3041-\u3096]/g, char =>
        String.fromCharCode(char.charCodeAt(0) + 0x60)
    );
}

function sanitizeGuestName(value) {
    return Array.from(hiraganaToKatakana(value))
        .filter(char => guestNameAllowedPattern.test(char))
        .join("");
}

function isValidGuestName(value) {
    return guestNameAllowedPattern.test(value);
}

function normalizeGuestNameInput() {
    const cleanedName = sanitizeGuestName(inputName.value);

    if (inputName.value !== cleanedName) {
        inputName.value = cleanedName;
    }
}

const EARLY_HOURS = ["06:05", "06:20", "06:40", "07:00"];
const LATE_HOURS = ["07:30", "08:00", "08:30", "09:00", "09:30", "10:00"];

const seatMap = {
    "06:05_ラッキータクシー": 8, "06:05_ホテル": 7,
    "06:20_ラッキータクシー": 8, "06:20_ホテル": 7,
    "06:40_ラッキータクシー": 8, "06:40_ホテル": 7,
    "07:00_ラッキータクシー": 8, "07:00_ホテル": 7,
    "07:30_ホテル": 7, "08:00_ホテル": 7, "08:30_ホテル": 7,
    "09:00_ホテル": 7, "09:30_ホテル": 7, "10:00_ホテル": 7
};
function getTodayString() {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

// ── TRANG TOGGLE ──
function setPageView(mode) {
    const isEarly = mode === "early";

    if (pageEarlyView) {
        pageEarlyView.classList.toggle("hidden", !isEarly);
    }

    if (pageLateView) {
        pageLateView.classList.toggle("hidden", isEarly);
    }

    document.querySelectorAll(".btnPageEarly")
        .forEach(btn => btn.classList.toggle("active", isEarly));

    document.querySelectorAll(".btnPageLate")
        .forEach(btn => btn.classList.toggle("active", !isEarly));
}

document.addEventListener("click", function (e) {
    const target = e.target.closest(".btnPageEarly");
    if (target) {
        setPageView("early");
        return;
    }

    const lateTarget = e.target.closest(".btnPageLate");
    if (lateTarget) {
        setPageView("late");
    }
});
function getDateString(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}
function switchPageByTime(time) {
    if (LATE_HOURS.includes(time)) {
        setPageView("late");
    }
    else if (EARLY_HOURS.includes(time)) {
        setPageView("early");
    }
}
const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
adminDate.value = getDateString(tomorrow);

prevDayBtn.addEventListener("click", () => { const d = new Date(adminDate.value); d.setDate(d.getDate() - 1); adminDate.value = getDateString(d); loadReservations(); });
nextDayBtn.addEventListener("click", () => { const d = new Date(adminDate.value); d.setDate(d.getDate() + 1); adminDate.value = getDateString(d); loadReservations(); });
updateBtn.addEventListener("click", () => { const nextDay = new Date(); nextDay.setDate(nextDay.getDate() + 1); adminDate.value = getDateString(nextDay); loadReservations(); });
adminDate.addEventListener("change", () => loadReservations());

btnSeatAri.addEventListener("click", () => { soinetSeatStatus = soinetSeatStatus === "ari" ? "" : "ari"; updateSeatBtns(); });
btnSeatNashi.addEventListener("click", () => { soinetSeatStatus = soinetSeatStatus === "nashi" ? "" : "nashi"; updateSeatBtns(); });

function updateSeatBtns() {
    btnSeatAri.className = "seat-btn-compact" + (soinetSeatStatus === "ari" ? " selected-ari" : "");
    btnSeatNashi.className = "seat-btn-compact" + (soinetSeatStatus === "nashi" ? " selected-nashi" : "");
}

stayToggle.addEventListener("click", () => {
    stayActive = !stayActive; stayToggle.textContent = stayActive ? "ON" : "OFF"; stayToggle.classList.toggle("active", stayActive);
});

inputName.addEventListener("compositionstart", () => {
    isComposingGuestName = true;
});

inputName.addEventListener("compositionend", () => {
    isComposingGuestName = false;
    normalizeGuestNameInput();
});

inputName.addEventListener("input", () => {
    if (isComposingGuestName) return;
    normalizeGuestNameInput();
});

inputName.addEventListener("blur", () => {
    normalizeGuestNameInput();
});
// =========================
// ENTER KEY FLOW
// Room -> Name -> Adults -> Save
// =========================

inputRoom.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;

    e.preventDefault();
    inputName.focus();
});

inputName.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;

    e.preventDefault();
    selAdults.focus();

    if (selAdults.select) {
        selAdults.select();
    }
});

selAdults.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;

    e.preventDefault();

    reserveForm.requestSubmit();
});

function openCreateBookingPopup(btn) {
    if (!btn || !popup) return;

    popup.dataset.time = btn.dataset.time;
    popup.dataset.car = btn.dataset.car;

    bookingTime.value = btn.dataset.time;

    popup.dataset.editId = "";
    popup.dataset.editDate = "";

    popup.classList.remove("hidden");
    resetForm();
    populateExistingGroups();
    setTimeout(() => {
        if (inputRoom) inputRoom.focus();
    }, 0);
}

document.addEventListener("click", (e) => {
    const btn = e.target.closest(".reserve-btn");
    if (!btn) return;

    openCreateBookingPopup(btn);
});

function resetForm() {
    if (reserveForm) reserveForm.reset();
    soinetSeatStatus = "";
    updateSeatBtns();
    stayActive = false;
    if (stayToggle) {
        stayToggle.textContent = "OFF";
        stayToggle.classList.remove("active");
    }
    document.querySelectorAll('.stepper-input input').forEach(input => input.value = 0);
    if (groupIcon) groupIcon.value = "";
    if (existingGroupsSelect) existingGroupsSelect.value = "";
    document.querySelectorAll('.note-chip').forEach(c => c.classList.remove('active'));
}

if (closePopup) {
    closePopup.addEventListener("click", () => { popup.classList.add("hidden"); });
}

if (popup) {
    popup.addEventListener("click", (e) => {
        if (e.target === popup) {
            popup.classList.add("hidden");
            resetForm();
            popup.dataset.editId = "";
        }
    });
}

reserveForm.addEventListener("submit", async (e) => {
    if (!ensureDbReady()) return;
    e.preventDefault();

    // 1. Kiểm tra bắt buộc nhập Số phòng (Không được để trống)
    // const roomValue = inputRoom.value.trim();


    // 2. Kiểm tra bắt buộc nhập Số hành khách (Người lớn phải lớn hơn 0)
    const adults = Number(selAdults.value) || 0;
    if (adults <= 0) {
        showToast("大人 の人数を入力してください (Vui lòng nhập số lượng người lớn)");
        selAdults.focus();
        return;
    }

    const nameValue = sanitizeGuestName(inputName.value).trim();
    if (!isValidGuestName(nameValue)) {
        showToast("お名前は英字とカタカナだけ入力できます。");
        inputName.focus();
        return;
    }
    inputName.value = nameValue;

    const editId = popup.dataset.editId;
    const saveDate = editId
        ? popup.dataset.editDate
        : adminDate.value;

    // Nếu thỏa mãn cả 2 điều kiện trên thì tiến hành lưu dữ liệu lên Firebase
    const now = Date.now();

    const oldTime = editId ? originalTime : bookingTime.value;
    const newTime = bookingTime.value;

    let targetCar = popup.dataset.car;

    // sớm -> muộn
    if (
        EARLY_HOURS.includes(oldTime) &&
        LATE_HOURS.includes(newTime)
    ) {
        targetCar = "ホテル";
    }

    // muộn -> sớm
    else if (
        LATE_HOURS.includes(oldTime) &&
        EARLY_HOURS.includes(newTime)
    ) {

        const carChoice = await showSelect(
            "車を選択してください",
            [
                { value: "2", label: "ホテル" },
                { value: "1", label: "ラッキータクシー" }
            ]
        );

        if (carChoice === null) {
            return;
        }

        targetCar =
            carChoice === "2"
                ? "ホテル"
                : "ラッキータクシー";
    }
    const data = {
        bookingSource: "staff",
        date: saveDate,
        time: bookingTime.value,
        car: targetCar,
        groupIcon: groupIcon.value,
        stay: stayActive,
        room: inputRoom.value.trim(),
        name: nameValue,
        note: inputNote.value,
        adults: adults,
        soinet: Number(selSoinet.value) || 0,
        soinetSeat: soinetSeatStatus,
        tokudai: Number(lugTokudai.value) || 0,
        large: Number(lugLarge.value) || 0,
        medium: Number(lugMedium.value) || 0,
        small: Number(lugSmall.value) || 0,
        stroller: 0,
        golf: 0,
        updatedAt: now
    };
    const allowSave =
        await checkCrowdedWarning(
            saveDate,
            data.time,
            data.car,
            data,
            editId || null
        );

    if (!allowSave) {
        return;
    }
    try {
        if (editId) {

            const oldTime = originalTime;
            const oldCar = popup.dataset.car;

            const isMove =
                oldTime !== data.time ||
                oldCar !== data.car;

            // =====================
            // Chỉ sửa thông tin
            // =====================
            if (!isMove) {

                await db.ref(
                    "reservations/" +
                    saveDate +
                    "/" +
                    editId
                ).update({
                    ...data,
                    updatedAt: now
                });

            }

            // =====================
            // Đổi giờ / đổi xe
            // =====================
            else {

                await db.ref(
                    "reservations/" +
                    saveDate +
                    "/" +
                    editId
                ).update({
                    status: "moved",
                    movedTo: data.time,
                    updatedAt: now
                });

                await db.ref(
                    "reservations/" +
                    data.date
                ).push({
                    ...data,
                    createdAt: now
                });

            }

        } else {

            await db.ref(
                "reservations/" +
                data.date
            ).push({
                ...data,
                createdAt: now
            });

        }
    } catch (error) {
        console.error(error);
        showToast("保存失敗");
        return;
    }

    popup.classList.add("hidden");
    resetForm();
    popup.dataset.editId = "";
    switchPageByTime(data.time);
    loadReservations();
});
function getBookingSeatCount(item) {


    let seats = Number(item.adults || 0);

    if (item.soinetSeat === "ari") {
        seats += Number(item.soinet || 0);
    }

    return seats;
}

async function checkCrowdedWarning(
    date,
    targetTime,
    targetCar,
    bookingData,
    excludeId = null
) {

    const snap =
        await db.ref("reservations/" + date).get();

    const allData = snap.val() || {};

    let usedSeats = 0;

    Object.entries(allData).forEach(([id, item]) => {

        if (
            item.archived ||
            item.status === "canceled" ||
            item.status === "moved"
        ) {
            return;
        }

        if (excludeId && id === excludeId) {
            return;
        }

        if (
            item.time === targetTime &&
            item.car === targetCar
        ) {

            usedSeats += getBookingSeatCount(item);

        }

    });

    const newSeats =
        getBookingSeatCount(bookingData);

    const totalSeats =
        usedSeats + newSeats;

    if (totalSeats >= 7) {

        return await showConfirm(
            `${targetTime} ${targetCar}\n\n` +
            `現在 ${usedSeats}名\n` +
            `追加後 ${totalSeats}名になります。\n\n` +
            `このまま登録しますか？`
        );

    }

    return true;
}
// ── ACTION HANDLING (password disabled) ──
function executePendingAction(actionType, extraData = null) {
    pendingActionType = actionType;
    pendingItemData = extraData;
    executeAction();
}

async function executeAction() {
    if (!ensureDbReady()) return;
    try {
        if (pendingActionType === "delete_form") {
            const ref = db.ref(
                "reservations/" +
                popup.dataset.editDate +
                "/" +
                popup.dataset.editId
            );

            await ref.update({
                status: "canceled",
                canceledAt: Date.now(),
                updatedAt: Date.now()
            });

            popup.classList.add("hidden");
            resetForm();
            popup.dataset.editId = "";
        }
        else if (pendingActionType === "delete_quick") {
            if (!pendingItemData) return;

            const ref = db.ref(
                "reservations/" +
                pendingItemData.date +
                "/" +
                pendingItemData.id
            );

            await ref.update({
                archived: true,
                archivedAt: Date.now(),
                updatedAt: Date.now()
            });
        }
        else if (pendingActionType === "move") {
            const movingBooking = dragBooking;

            if (!movingBooking) return;

            const snapshot = await db.ref(
                "reservations/" + movingBooking.date
            ).get();

            const allData = snapshot.val() || {};
            globalCurrentData = allData;

            let usedSeats = 0;

            Object.values(allData).forEach(item => {

                if (
                    item.archived ||
                    item.status === "canceled" ||
                    item.status === "moved"
                ) {
                    return;
                }

                if (
                    item.time === pendingTargetTime &&
                    item.car === pendingTargetCar
                ) {

                    usedSeats += getBookingSeatCount(item);

                }

            });

            const moveSeats =
                getBookingSeatCount(movingBooking);
            const crowdedTotal =
                usedSeats + moveSeats;

            if (crowdedTotal >= 7) {

                const ok = await showConfirm(
                    `${pendingTargetTime} ${pendingTargetCar}\n\n` +
                    `移動後 ${crowdedTotal}名になります。\n\n` +
                    `移動しますか？`
                );

                if (!ok) {

                    dragBooking = null;
                    return;

                }

            }

            const maxSeats =
                seatMap[
                pendingTargetTime +
                "_" +
                pendingTargetCar
                ];

            if (
                usedSeats + moveSeats >
                maxSeats
            ) {

                showToast(
                    `満席です。\n\n残り ${maxSeats - usedSeats
                    }席`
                );

                dragBooking = null;
                return;
            }
            const parentRef = db.ref(
                "reservations/" +
                movingBooking.date
            );

            const newRef = parentRef.push();

            const newData = {
                ...movingBooking,
                time: pendingTargetTime,
                car: pendingTargetCar,
                movedFrom: movingBooking.time,
                createdAt: Date.now(),
                updatedAt: Date.now()
            };

            delete newData.id;
            delete newData.status;
            delete newData.movedTo;

            const updates = {};
            updates[newRef.key] = newData;

            updates[movingBooking.id + "/status"] = "moved";
            updates[movingBooking.id + "/movedTo"] = pendingTargetTime;
            updates[movingBooking.id + "/updatedAt"] = Date.now();

            await parentRef.update(updates);

            if (LATE_HOURS.includes(pendingTargetTime)) {
                setPageView("late");
            }
            else if (EARLY_HOURS.includes(pendingTargetTime)) {
                setPageView("early");
            }

            dragBooking = null;
        }
    }
    catch (error) {
        console.error(error);
        showToast("更新失敗");
    }
    finally {
        pendingItemData = null;
    }
}
function applySearchFilter() {
    if (!searchInput) return;

    const keyword = searchInput.value.trim().toLowerCase();

    document.querySelectorAll(".guest-line").forEach(line => {
        const room = (line.dataset.room || "").toLowerCase();
        const name = (line.dataset.name || "").toLowerCase();
        const time = (line.dataset.time || "").toLowerCase();

        const matched = room.includes(keyword) || name.includes(keyword) || time.includes(keyword);
        line.style.display = matched ? "" : "none";
    });
}
if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
        if (!popup || !popup.dataset.editId) return;

        const ok = await showConfirm(
            `R${inputRoom.value || "-"} ${inputName.value || ""}様 の予約をキャンセルしますか？`
        );

        if (!ok) return;

        executePendingAction("delete_form");
    });
}
// ==========================================
// KHAI BÁO BỔ SUNG CÁC BIẾN THIẾU Ở ĐẦU FILE (Nếu chưa có)
// ==========================================
const clearSearchBtn = document.getElementById("clearSearchBtn");
const searchResults = document.getElementById("searchResults");


// ── LOAD RESERVATIONS ──
async function loadReservations() {

    if (!adminDate || !adminDate.value || !db) {
        return;
    }

    const selectedDate = adminDate.value;
    // THÊM 2 DÒNG NÀY VÀO ĐÂY:
    const days = ["日", "月", "火", "水", "木", "金", "土"];
    document.getElementById("dayOfWeek").innerText = `(${days[new Date(selectedDate).getDay()]})`;

    const stopSnap = await db.ref(
        "stopHotelEarly/" + selectedDate
    ).get();

    const hotelEarlyStop =
        stopSnap.exists();

    // === HOÁN ĐỔI TÊN CỘT HEADER KHI STOP ===
    const thCells = document.querySelectorAll('#pageEarlyView .th-cell.car-col');
    if (thCells.length >= 2) {
        if (hotelEarlyStop) {
            thCells[0].innerHTML = 'ホテル車';
            thCells[1].innerHTML = 'ラッキータクシー <button id="hotelStopBtn" class="stop-btn">STOP</button>';
        } else {
            thCells[0].innerHTML = 'ラッキータクシー';
            thCells[1].innerHTML = 'ホテル車 <button id="hotelStopBtn" class="stop-btn">STOP</button>';
        }
    }

    const requestId = ++loadReservationsRequestId;

    fullCarMap = {};

    if (currentReservationRef) {
        currentReservationRef.off();
        currentReservationRef = null;
    }

    db.ref("fullCars/" + selectedDate)
        .once("value")
        .then(fullSnap => {

            if (
                requestId !== loadReservationsRequestId ||
                selectedDate !== adminDate.value
            ) {
                return;
            }

            fullCarMap = fullSnap.val() || {};

            currentReservationRef =
                db.ref("reservations/" + selectedDate);

            currentReservationRef.on("value", (snapshot) => {

                if (
                    requestId !== loadReservationsRequestId ||
                    selectedDate !== adminDate.value
                ) {
                    return;
                }

                const data = snapshot.val();
                globalCurrentData = data || {};

                // =========================
                // RESET UI
                // =========================

                document.querySelectorAll(".guest-row")
                    .forEach(row => row.innerHTML = "");

                document.querySelectorAll(".empty-text")
                    .forEach(el => {

                        el.classList.remove(
                            "few-seat",
                            "full-seat"
                        );

                        el.innerHTML =
                            "予約済 <span class='seat-count-num'>0</span>名";

                    });

                // =========================
                // SEAT COUNT
                // =========================

                const usedMap = {};

                if (data) {

                    Object.entries(data).forEach(([id, item]) => {
                        item.id = id;

                        if (
                            item.archived ||
                            item.status === "canceled" ||
                            item.status === "moved"
                        ) {
                            return;
                        }

                        const key =
                            item.time + "_" + item.car;

                        if (!usedMap[key]) {
                            usedMap[key] = 0;
                        }

                        let totalSeats =
                            Number(item.adults || 0);

                        if (item.soinetSeat === "ari") {

                            totalSeats +=
                                Number(item.soinet || 0);

                        }

                        usedMap[key] += totalSeats;

                    });

                }

                // =========================
                // UPDATE SEAT LABEL
                // =========================

                Object.keys(seatMap).forEach(key => {
                    const hotelEarlyTimes = [
                        "06:05",
                        "06:20",
                        "06:40",
                        "07:00"
                    ];

                    const [time, car] = key.split(/_(.+)/);

                    const btn = document.querySelector(
                        `.reserve-btn[data-time="${time}"][data-car="${car}"]`
                    );

                    if (!btn) return;

                    const td = btn.closest(".car-cell-box");
                    if (!td) return;

                    const emptyText = td.querySelector(".empty-text");
                    if (!emptyText) return;

                    const used = usedMap[key] || 0;
                    const max = seatMap[key];
                    const remain = max - used;
                    if (
                        hotelEarlyStop &&
                        car === "ホテル" &&
                        hotelEarlyTimes.includes(time)
                    ) {

                        emptyText.innerHTML = `
<div class="big-stop-x">✕</div>
`; return;
                    }

                    if (remain <= 0) {
                        emptyText.innerHTML =
                            `予約済 <span class="seat-count-num">${used}</span>名 <span class="seat-full-label">満車</span>`;
                        emptyText.classList.add("full-seat");
                        return;
                    }

                    if (fullCarMap[key]) {
                        emptyText.innerHTML =
                            `予約済 <span class="seat-count-num">${used}</span>名 <span class="seat-full-label">満車</span>`;
                        emptyText.classList.add("full-seat");
                        return;
                    }

                    emptyText.innerHTML =
                        `予約済 <span class="seat-count-num">${used}</span>名`;

                    if (remain === 1) {
                        emptyText.classList.add("few-seat");
                    }
                });

                Object.keys(fullCarMap).forEach(key => {

                    const [time, car] =
                        key.split(/_(.+)/);

                    const btn =
                        document.querySelector(
                            `.reserve-btn[data-time="${time}"][data-car="${car}"]`
                        );

                    if (!btn) return;

                    const td =
                        btn.closest(".car-cell-box");

                    if (!td) return;

                    const emptyText =
                        td.querySelector(".empty-text");

                    if (!emptyText) return;

                    const used = usedMap[key] || 0;

                    emptyText.innerHTML =
                        `予約済 <span class="seat-count-num">${used}</span>名 <span class="seat-full-label">満車</span>`;

                    emptyText.classList.add("full-seat");

                });

                if (!data) return;
                const bookingList =
                    Object.entries(data)
                        .map(([id, item]) => ({
                            id,
                            ...item
                        }));
                bookingList.sort((a, b) => {

                    const aGroup =
                        a.groupIcon ? 1 : 0;

                    const bGroup =
                        b.groupIcon ? 1 : 0;

                    if (aGroup !== bGroup) {
                        return bGroup - aGroup;
                    }

                    return (
                        Number(a.createdAt || 0)
                        -
                        Number(b.createdAt || 0)
                    );

                });
                // =========================
                // RENDER BOOKINGS
                // =========================

                const roomCountMap = {};
                const nameCountMap = {};

                Object.values(data).forEach(item => {
                    if (
                        item.archived ||
                        item.status === "canceled" ||
                        item.status === "moved"
                    ) {
                        return;
                    }

                    const roomKey = String(item.room || "").trim().toLowerCase();
                    const nameKey = String(item.name || "").trim().toLowerCase();

                    if (roomKey) {
                        roomCountMap[roomKey] = (roomCountMap[roomKey] || 0) + 1;
                    }

                    if (nameKey) {
                        nameCountMap[nameKey] = (nameCountMap[nameKey] || 0) + 1;
                    }
                });

                bookingList.forEach(item => {

                    if (item.archived) {
                        return;
                    }

                    item.date = selectedDate;

                    const btn = document.querySelector(
                        `.reserve-btn[data-time="${item.time}"][data-car="${item.car}"]`
                    );

                    if (!btn) return;

                    const td = btn.closest(".car-cell-box");
                    if (!td) return;

                    let guestRow = td.querySelector(".guest-row");
                    if (!guestRow) {
                        guestRow = document.createElement("div");
                        guestRow.className = "guest-row";
                        td.prepend(guestRow);
                    }

                    const isCanceled = item.status === "canceled";
                    const isMoved = item.status === "moved";
                    const isDone = item.status === "done";

                    const isNewToday =
                        !isCanceled &&
                        !isMoved &&
                        !isDone &&
                        isTodayBooking(item.date) &&
                        isTodayTimestamp(item.createdAt);

                    const roomKey = String(item.room || "").trim().toLowerCase();
                    const nameKey = String(item.name || "").trim().toLowerCase();

                    const isDuplicateBooking =
                        !isCanceled &&
                        !isMoved &&
                        (
                            (roomKey && roomCountMap[roomKey] > 1) ||
                            (nameKey && nameCountMap[nameKey] > 1)
                        );

                    const line = document.createElement("div");
                    line.className = "guest-line";
                    line.dataset.time = item.time || "";
                    line.dataset.room = item.room || "";
                    line.dataset.name = item.name || "";

                    if (isDone) line.classList.add("is-done");
                    if (isMoved) line.classList.add("is-moved");
                    if (isCanceled) line.classList.add("is-canceled");
                    if (isNewToday) line.classList.add("is-new-today");
                    if (isDuplicateBooking) line.classList.add("is-duplicate-booking");

                    const adultsCount = Number(item.adults || 0);
                    const soinetCount = Number(item.soinet || 0);

                    let paxDisplay = `<span class="flat-pax">${adultsCount}名</span>`;

                    if (soinetCount > 0) {
                        const seatLabel = item.soinetSeat === "ari" ? "席あり" : "席なし";
                        paxDisplay += `
                            <span class="flat-inf-label">+ ${soinetCount}INF</span>
                            <span class="flat-inf-bracket">(${seatLabel})</span>
                        `;
                    }

                    let luggageText = "";
                    if (Number(item.tokudai || 0) > 0) luggageText += ` (特大${item.tokudai})`;
                    if (Number(item.large || 0) > 0) luggageText += ` (大${item.large})`;
                    if (Number(item.medium || 0) > 0) luggageText += ` (中${item.medium})`;
                    if (Number(item.small || 0) > 0) luggageText += ` (小${item.small})`;

                    if (item.note && item.note.trim() !== "") {
                        luggageText += ` (${item.note.trim()})`;
                    }

                    const stayText = item.stay ? `<span class="stay-label">[ステイ]</span>` : "";
                    const groupIconText = item.groupIcon ? `<span class="group-icon">${item.groupIcon}</span>` : "";

                    const mainContentBlock = document.createElement("div");
                    mainContentBlock.className = "guest-main-content-block";
                    mainContentBlock.innerHTML = `
                        <span class="flat-room">
                            ${isDuplicateBooking ? "<span class='duplicate-star'>★</span>" : ""}
                            ${item.room ? `R${item.room}` : "-"}
                        </span>
                        <span class="guest-name-text">${item.name || ""}</span>
                        ${paxDisplay}
                        ${stayText}
                        <span class="lug-text-summary">${luggageText}</span>
                        ${groupIconText}
                    `;

                    const rightActionsBlock = document.createElement("div");
                    rightActionsBlock.className = "guest-right-actions-block";

                    if (isMoved && item.movedTo) {
                        rightActionsBlock.innerHTML += `<span class="dest-label">→ ${item.movedTo} 変</span>`;
                    }

                    if (isNewToday) {
                        rightActionsBlock.innerHTML += `<span class="new-booking-label">新</span>`;
                    }

                    if (isCanceled || isMoved) {
                        const statusLabel = document.createElement("span");
                        statusLabel.className = "cxl-label";
                        statusLabel.textContent = isCanceled ? "CXL" : " ";
                        rightActionsBlock.appendChild(statusLabel);

                        const quickDelBtn = document.createElement("button");
                        quickDelBtn.className = "quick-del-btn";
                        quickDelBtn.innerHTML = "&times;";
                        quickDelBtn.type = "button";

                        quickDelBtn.addEventListener("click", async (e) => {
                            e.stopPropagation();
                            const ok = await showConfirm(`R${item.room || "-"} ${item.name || ""}様\n\n完全削除しますか？`);
                            if (!ok) return;
                            executePendingAction("delete_quick", item);
                        });

                        rightActionsBlock.appendChild(quickDelBtn);
                    }

                    // ── TỐI ƯU HÓA LOGIC KÉO THẢ (DRAG & DROP) ──
                    let suppressNextClick = false;

                    if (!isCanceled && !isMoved) {
                        line.draggable = false;
                        line.style.touchAction = "none"; // Ngăn trình duyệt cuộn trang khi đang kéo thả
                        const HOLD_TO_DRAG_MS = 1000;
                        let pointerDragState = null;
                        let lastPageSwitchAt = 0;
                        let holdTimer = null;

                        let ghostEl = null;

                        const clearDragUi = () => {
                            line.classList.remove("dragging");
                            clearDragOverCells();
                            if (ghostEl) {
                                ghostEl.remove();
                                ghostEl = null;
                            }
                        };

                        const getDropBoxAt = (clientX, clientY) => {
                            if (ghostEl) ghostEl.style.pointerEvents = "none";
                            const target = document.elementFromPoint(clientX, clientY);
                            if (ghostEl) ghostEl.style.pointerEvents = "none";
                            return target ? target.closest(".car-cell-box") : null;
                        };

                        const startDragGhost = (clientX, clientY) => {
                            if (!pointerDragState || pointerDragState.dragging) return;

                            pointerDragState.dragging = true;
                            suppressNextClick = true;
                            dragBooking = item;
                            line.classList.add("dragging");

                            ghostEl = line.cloneNode(true);
                            ghostEl.style.cssText = `
                                position: fixed;
                                z-index: 9999;
                                pointer-events: none;
                                opacity: 0.85;
                                box-shadow: 0 8px 24px rgba(0,0,0,0.25);
                                border-radius: 8px;
                                width: ${line.offsetWidth}px;
                                transform: rotate(2deg) scale(1.04);
                                transition: transform 0.1s;
                                left: ${clientX - pointerDragState.offsetX}px;
                                top: ${clientY - pointerDragState.offsetY}px;
                            `;
                            document.body.appendChild(ghostEl);
                        };

                        const handlePointerMove = (e) => {
                            if (!pointerDragState || pointerDragState.pointerId !== e.pointerId) return;
                            if (!pointerDragState.dragging) return;

                            e.preventDefault();
                            if (ghostEl) {
                                ghostEl.style.left = (e.clientX - pointerDragState.offsetX) + "px";
                                ghostEl.style.top = (e.clientY - pointerDragState.offsetY) + "px";
                            }

                            const targetEl = document.elementFromPoint(e.clientX, e.clientY);
                            const pageButton = targetEl ? targetEl.closest(".btnPageEarly, .btnPageLate") : null;
                            if (pageButton) {
                                const now = Date.now();
                                if (now - lastPageSwitchAt > 500) {
                                    lastPageSwitchAt = now;
                                    pageButton.click();
                                }
                            }

                            const dropBox = getDropBoxAt(e.clientX, e.clientY);
                            clearDragOverCells();
                            if (dropBox) dropBox.classList.add("drag-over");
                        };

                        const handlePointerUp = async (e) => {
                            if (!pointerDragState || pointerDragState.pointerId !== e.pointerId) return;

                            if (holdTimer) {
                                clearTimeout(holdTimer);
                                holdTimer = null;
                            }

                            const wasDragging = pointerDragState.dragging;
                            pointerDragState = null;

                            document.removeEventListener("pointermove", handlePointerMove);
                            document.removeEventListener("pointerup", handlePointerUp);
                            document.removeEventListener("pointercancel", handlePointerCancel);

                            if (!wasDragging) return;

                            e.preventDefault();
                            const dropBox = getDropBoxAt(e.clientX, e.clientY);
                            clearDragUi();

                            if (!dropBox) {
                                dragBooking = null;
                                return;
                            }

                            pendingTargetTime = dropBox.dataset.time;
                            pendingTargetCar = dropBox.dataset.car;

                            // Nếu thả trúng ngay ô cũ thì hủy bỏ hành động
                            if (item.time === pendingTargetTime && item.car === pendingTargetCar) {
                                dragBooking = null;
                                return;
                            }

                            // Xác nhận và thực hiện di chuyển
                            const displayRoom = item.room ? `R${item.room}` : "部屋なし";
                            const ok = await showConfirm(`${displayRoom} を ${pendingTargetTime} (${pendingTargetCar}) へ 移動しますか？`);
                            if (ok) {
                                executePendingAction("move");
                            } else {
                                dragBooking = null; // Reset nếu hủy
                            }
                        };

                        const handlePointerCancel = () => {
                            if (holdTimer) {
                                clearTimeout(holdTimer);
                                holdTimer = null;
                            }
                            pointerDragState = null;
                            document.removeEventListener("pointermove", handlePointerMove);
                            document.removeEventListener("pointerup", handlePointerUp);
                            document.removeEventListener("pointercancel", handlePointerCancel);
                            dragBooking = null;
                            clearDragUi();
                        };

                        line.addEventListener("pointerdown", (e) => {
                            if (e.target.closest(".quick-del-btn")) return;
                            if (e.pointerType === "mouse" && e.button !== 0) return;

                            const rect = line.getBoundingClientRect();
                            pointerDragState = {
                                pointerId: e.pointerId,
                                startX: e.clientX,
                                startY: e.clientY,
                                startTime: Date.now(),
                                offsetX: e.clientX - rect.left,
                                offsetY: e.clientY - rect.top,
                                dragging: false
                            };

                            if (holdTimer) clearTimeout(holdTimer);
                            holdTimer = setTimeout(() => {
                                if (!pointerDragState) return;
                                startDragGhost(e.clientX, e.clientY);
                            }, HOLD_TO_DRAG_MS);

                            document.addEventListener("pointermove", handlePointerMove, { passive: false });
                            document.addEventListener("pointerup", handlePointerUp);
                            document.addEventListener("pointercancel", handlePointerCancel);
                        });
                    }

                    let clickTimer = null;
                    line.addEventListener("click", (e) => {
                        if (suppressNextClick) {
                            suppressNextClick = false;
                            return;
                        }
                        if (e.target.classList.contains("quick-del-btn")) return;

                        if (clickTimer) {
                            clearTimeout(clickTimer);
                            clickTimer = null;
                            toggleDoneStatus(item);
                        } else {
                            clickTimer = setTimeout(() => {
                                openEditPopup(item);
                                clickTimer = null;
                            }, 250);
                        }
                    });

                    line.appendChild(mainContentBlock);
                    line.appendChild(rightActionsBlock);
                    guestRow.appendChild(line);
                });

                applySearchFilter();
            });
        })
        .catch(error => {
            console.error(error);
            showToast("予約データの読み込みに失敗しました");
        });
} // <--- ĐÓNG ĐÚNG HÀM loadReservations TẠI ĐÂY!


// ==========================================
// CÁC HÀM PHỤ TRỢ & SỰ KIỆN TOÀN CỤC (ĐƯỢC ĐƯA RA NGOÀI)
// ==========================================

function openEditPopup(item) {
    document.getElementById("timePreview").innerHTML = "";
    popup.classList.remove("hidden");
    popup.dataset.editId = item.id;
    popup.dataset.editDate = item.date;
    popup.dataset.time = item.time;
    originalTime = item.time;
    bookingTime.value = item.time;

    groupIcon.value = item.groupIcon || "";
    populateExistingGroups();
    if (existingGroupsSelect) existingGroupsSelect.value = item.groupIcon || "";

    popup.dataset.car = item.car;
    inputRoom.value = item.room || "";
    inputName.value = item.name || "";
    inputNote.value = item.note || "";
    selAdults.value = item.adults || 0;
    selSoinet.value = item.soinet || 0;
    soinetSeatStatus = item.soinetSeat || "";
    updateSeatBtns();

    stayActive = item.stay || false;
    stayToggle.textContent = stayActive ? "ON" : "OFF";
    stayToggle.classList.toggle("active", stayActive);

    lugTokudai.value = item.tokudai || 0;
    lugLarge.value = item.large || 0;
    lugMedium.value = item.medium || 0;
    lugSmall.value = item.small || 0;
}

async function toggleDoneStatus(item) {
    const isCanceled = item.status === "canceled";
    const isMoved = item.status === "moved";
    const isDone = item.status === "done";
    if (!isTodayBooking(item.date)) return;
    if (isMoved) return;

    const ref = db.ref("reservations/" + item.date + "/" + item.id);
    try {
        if (isDone || isCanceled) {
            await ref.child("status").remove();
        } else {
            await ref.update({ status: "done" });
        }
    } catch (error) {
        console.error(error);
        showToast("更新失敗");
    }
}

bookingTime.addEventListener("change", () => {
    const newTime = bookingTime.value;
    const wrap = document.getElementById("timePreview");

    if (!originalTime || originalTime === newTime) {
        wrap.innerHTML = "";
        return;
    }

    wrap.innerHTML = `
        <span class="old-time">${originalTime}</span>
        <span class="time-arrow">→</span>
        <span class="new-time">${newTime}</span>
    `;
});

document.querySelectorAll('.stepper-input').forEach(stepper => {
    const minusBtn = stepper.querySelector('.minus');
    const plusBtn = stepper.querySelector('.plus');
    const input = stepper.querySelector('input[type="number"]');

    minusBtn.addEventListener('click', () => {
        let val = parseInt(input.value) || 0;
        let min = parseInt(input.min) || 0;
        if (val > min) input.value = val - 1;
    });
    plusBtn.addEventListener('click', () => {
        let val = parseInt(input.value) || 0;
        let max = parseInt(input.max) || 99;
        if (val < max) input.value = val + 1;
    });
});

function isTodayBooking(dateStr) {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    return dateStr === `${y}-${m}-${d}`;
}

function isTodayTimestamp(timestamp) {
    if (!timestamp) return false;
    const createdDate = new Date(Number(timestamp));
    if (Number.isNaN(createdDate.getTime())) return false;
    return getDateString(createdDate) === getTodayString();
}

searchInput.addEventListener("input", () => {
    applySearchFilter();
});

const searchBtn = document.getElementById("searchBtn");

if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
        searchInput.value = "";
        document.querySelectorAll(".guest-line").forEach(line => {
            line.style.display = "";
        });
        if (searchResults) {
            searchResults.innerHTML = "";
        }
        searchInput.focus();
    });
}

// ========================================
// XỬ LÝ SỰ KIỆN TÌM KIẾM & CLICK MỞ POPUP (ĐÃ CẬP NHẬT CHUẨN)
// ========================================
if (searchBtn) {
    searchBtn.addEventListener("click", () => {
        if (!searchInput) return;
        const keyword = searchInput.value.trim().toLowerCase();
        if (!searchResults) return;
        searchResults.innerHTML = "";

        document.querySelectorAll(".guest-line").forEach(line => {
            const room = (line.dataset.room || "").toLowerCase();
            const name = (line.dataset.name || "").toLowerCase();
            const time = (line.dataset.time || "").toLowerCase();

            if (room.includes(keyword) || name.includes(keyword) || time.includes(keyword)) {
                // Tạo phần tử div kết quả tìm kiếm để gán sự kiện click trực tiếp
                const resultItem = document.createElement("div");
                resultItem.className = "searchResults";
                resultItem.style.cssText = "padding: 8px 10px; border-bottom: 1px solid #e2e8f0; cursor: pointer;";

                resultItem.innerHTML = `
                    <span style="font-weight: bold; color: #2563eb; margin-right: 8px;">[${line.dataset.time || "-"}]</span> 
                    ${line.innerText}
                `;

                // Giả lập hành vi click vào dòng gốc ở bảng chính khi click vào kết quả này
                resultItem.addEventListener("click", () => {
                    line.click();
                });

                searchResults.appendChild(resultItem);
            }
        });
    });
}

// ========================================
// EXPORT EXCEL
// ========================================
document.querySelectorAll(".exportExcelBtn").forEach(btn => {
    btn.addEventListener("click", exportExcel);
});

function createStopLineImageId(workbook) {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 1800;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 14;
    ctx.lineCap = "square";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(canvas.width, canvas.height);
    ctx.stroke();

    return workbook.addImage({
        base64: canvas.toDataURL("image/png"),
        extension: "png"
    });
}

function markHotelStopCells(workbook, sheet) {
    if (!sheet) return;

    const imageId = createStopLineImageId(workbook);
    sheet.addImage(imageId, "D5:D44");
}

function createStopTextImageId(workbook) {
    const canvas = document.createElement("canvas");
    canvas.width = 220;
    canvas.height = 520;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.ellipse(
        canvas.width / 2,
        canvas.height / 2,
        92,
        232,
        0,
        0,
        Math.PI * 2
    );
    ctx.stroke();

    ctx.fillStyle = "#000000";
    ctx.font = "bold 70px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ["S", "T", "O", "P"].forEach((letter, index) => {
        ctx.fillText(letter, canvas.width / 2, 75 + index * 112);
    });

    return workbook.addImage({
        base64: canvas.toDataURL("image/png"),
        extension: "png"
    });
}

function markTimeStopLabel(workbook, sheet, time) {
    if (!sheet) return;

    const earlyStopLabelRows = {
        "06:05": 11,
        "06:20": 21,
        "06:40": 31,
        "07:00": 41
    };

    const lateStopLabelRows = {
        "07:30": { col: "A", row: 10 },
        "08:00": { col: "A", row: 21 },
        "08:30": { col: "A", row: 32 },
        "09:00": { col: "C", row: 10 },
        "09:30": { col: "C", row: 21 },
        "10:00": { col: "C", row: 32 }
    };

    if (earlyStopLabelRows[time] !== undefined) {
        const startRow = earlyStopLabelRows[time];
        const imageId = createStopTextImageId(workbook);
        sheet.addImage(imageId, `B${startRow}:B${startRow + 3}`);
        return;
    }

    const lateInfo = lateStopLabelRows[time];
    if (!lateInfo) return;

    const imageId = createStopTextImageId(workbook);
    sheet.addImage(imageId, `${lateInfo.col}${lateInfo.row}:${lateInfo.col}${lateInfo.row + 3}`);
}

// ========================================
// XUẤT EXCEL HỖ TRỢ HIỂN THỊ XE ĐẦY (FULLCARS)
// ========================================
async function exportExcel() {
    try {
        if (!adminDate || !adminDate.value) return;
        if (!db) {
            showToast("Firebase が未接続です");
            return;
        }
        const date = adminDate.value;
        const response = await fetch("./bus_booking1.xlsx");
        const arrayBuffer = await response.arrayBuffer();

        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(arrayBuffer);

        const sheetEarly = workbook.getWorksheet("6-7");
        const sheetLate = workbook.getWorksheet("7-10");

        const weekList = ["日", "月", "火", "水", "木", "金", "土"];
        const dateObj = new Date(date);
        const week = weekList[dateObj.getDay()];
        const [year, month, day] = date.split("-");

        const headerText = `${Number(month)}月 ${Number(day)}日（${week}）`;
        if (sheetEarly) sheetEarly.getCell("D1").value = headerText;
        if (sheetLate) sheetLate.getCell("D1").value = headerText;

        // 1. LẤY DỮ LIỆU ĐẶT PHÒNG KHÁCH HÀNG
        const snapshot = await db.ref("reservations/" + date).get();
        const data = snapshot.val() || {};

        // 2. LẤY DỮ LIỆU KHÓA XE ĐẦY (FULLCARS) THEO YÊU CẦU CỦA BẠN
        const fullSnap = await db.ref("fullCars/" + date).once("value");
        const fullCars = fullSnap.val() || {};

        const stopSnap = await db.ref("stopHotelEarly/" + date).once("value");
        const isStopped = stopSnap.exists(); // Kết quả là true nếu ngày đó có "STOP"

        // Kiểm tra nếu cả lịch đặt xe lẫn danh sách khóa xe đều trống thì mới báo không có dữ liệu
        if (Object.keys(data).length === 0 && Object.keys(fullCars).length === 0) {
            alert("データなし");
            return;
        }

        const earlyMap = {
            "06:05_ラッキータクシー": "C5", "06:05_ホテル": "D5",
            "06:20_ラッキータクシー": "C15", "06:20_ホテル": "D15",
            "06:40_ラッキータクシー": "C25", "06:40_ホテル": "D25",
            "07:00_ラッキータクシー": "C35", "07:00_ホテル": "D35"
        };
        const lateMap = {
            "07:30_ホテル": "B3", "08:00_ホテル": "B14", "08:30_ホテル": "B25",
            "09:00_ホテル": "D3", "09:30_ホテル": "D14", "10:00_ホテル": "D25"
        };

        // Xóa dữ liệu cũ trên các ô trong file mẫu trước khi điền dữ liệu mới
        if (sheetEarly) {
            Object.values(earlyMap).forEach(addr => { sheetEarly.getCell(addr).value = ""; });
        }
        if (sheetLate) {
            Object.values(lateMap).forEach(addr => { sheetLate.getCell(addr).value = ""; });
        }

        // Khởi tạo mảng trống cho tất cả các tuyến cố định nhằm đảm bảo kiểm tra được trạng thái khóa xe
        const grouped = {};
        const allKeys = [...Object.keys(earlyMap), ...Object.keys(lateMap)];
        allKeys.forEach(key => {
            grouped[key] = [];
        });

        // 3. GOM NHÓM DANH SÁCH KHÁCH HÀNG ĐẶT XE ĐANG HOẠT ĐỘNG
        const usedSeatMap = {};
        const totalMap = {};

        Object.values(data).forEach(item => {
            if (item.archived || item.status === "canceled" || item.status === "moved") return;

            const key = item.time + "_" + item.car;
            if (!grouped[key]) grouped[key] = [];

            let totalSeats = Number(item.adults || 0);
            if (item.soinetSeat === "ari") {
                totalSeats += Number(item.soinet || 0);
            }
            usedSeatMap[key] = (usedSeatMap[key] || 0) + totalSeats;
                        if (!totalMap[key]) {
                totalMap[key] = { adults: 0, soinet: 0, tokudai: 0, large: 0, medium: 0, small: 0 };
            }
            Object.keys(totalMap[key]).forEach(field => {
                totalMap[key][field] += Number(item[field] || 0);
            });

            let luggage = "";
            if (item.tokudai > 0) luggage += `特大${item.tokudai} `;
            if (item.large > 0) luggage += `大${item.large} `;
            if (item.medium > 0) luggage += `中${item.medium} `;
            if (item.small > 0) luggage += `小${item.small} `;
            const stay = item.stay ? "ステイ" : "";

            if (item.note && item.note.trim()) {
                luggage += `(${item.note.trim()}) `;
            }

            const adults = Number(item.adults || 0);
            const inf = Number(item.soinet || 0);
            let paxText = `${adults}名`;

            if (inf > 0) {
                const seatLabel = item.soinetSeat === "ari" ? "席あり" : "席なし";
                paxText += ` + ${inf}INF(${seatLabel})`;
            }

            const iconText = item.groupIcon ? ` ${item.groupIcon}` : "";
            function buildBookingText(item) {

                const adults = Number(item.adults || 0);
                const inf = Number(item.soinet || 0);

                let pax = `${adults}名`;

                if (inf > 0) {
                    pax += ` +${inf}INF`;
                    pax += item.soinetSeat === "ari"
                        ? "(席あり)"
                        : "(席なし)";
                }

                let luggage = "";

                if (item.tokudai > 0) luggage += ` 特大${item.tokudai}`;
                if (item.large > 0) luggage += ` 大${item.large}`;
                if (item.medium > 0) luggage += ` 中${item.medium}`;
                if (item.small > 0) luggage += ` 小${item.small}`;

                if (item.note?.trim()) {
                    luggage += ` (${item.note.trim()})`;
                }

                if (item.groupIcon) {
                    luggage += ` ${item.groupIcon}`;
                }

                if (item.stay) {
                    luggage += " ステイ";
                }

                const firstLine =
                    `${item.room || ""}｜${item.name || ""}様｜${pax}`;

                //---------------------------------
                // THỬ GHÉP TẤT CẢ
                //---------------------------------

                const fullText = firstLine + luggage;

                //---------------------------------
                // Nếu đủ ngắn thì chỉ dùng 1 dòng
                //---------------------------------

                if (fullText.length <= 30) {

                    return {
                        line1: fullText,
                        line2: ""
                    };

                }

                //---------------------------------
                // Nếu quá dài mới xuống dòng
                //---------------------------------

                return {
                    line1: firstLine,
                    line2: luggage.trim()
                };

            }
            grouped[key].push(
                buildBookingText(item)
            );
        });

        // 4. KIỂM TRA TRẠNG THÁI KHÓA XE (FULLCARS) ĐỂ ĐƯA VÀO FILE EXCEL
        const earlyFullTimes = new Set();
        const lateFullTimes = new Set();

        allKeys.forEach(key => {
            if (!fullCars[key]) return;

            const [time] = key.split("_");

            if (earlyMap[key]) {
                earlyFullTimes.add(time);
            } else if (lateMap[key]) {
                lateFullTimes.add(time);
            } else {
                // Nếu tuyến xe này bị bấm nút "満車" trên giao diện Admin, thêm nhãn cảnh báo vào Excel
                grouped[key].push({
                    line1: "★満車★",
                    line2: ""
                });
            }
        });

        allKeys.forEach(key => {
            const [time] = key.split("_");

            if (earlyMap[key] && usedSeatMap[key] >= seatMap[key]) {
                earlyFullTimes.add(time);
            } else if (lateMap[key] && usedSeatMap[key] >= seatMap[key]) {
                lateFullTimes.add(time);
            }
        });

        // 5. TIẾN HÀNH GHI DỮ LIỆU ĐÃ GOM NHÓM XUỐNG CÁC Ô SỰ KIỆN TRONG EXCEL
        Object.entries(grouped).forEach(([key, list]) => {
            let sheet = null;
            let baseCell = null;

            if (earlyMap[key]) { sheet = sheetEarly; baseCell = earlyMap[key]; }
            else if (lateMap[key]) { sheet = sheetLate; baseCell = lateMap[key]; }

            if (!sheet || !baseCell) return;

            const col = baseCell.replace(/[0-9]/g, "");
            const baseRow = parseInt(baseCell.replace(/\D/g, ""));

            let row = baseRow;

            list.forEach(item => {
                if (item.line2) {

                    // Merge 2 ô
                    sheet.mergeCells(`${col}${row}:${col}${row + 1}`);

                    const cell = sheet.getCell(`${col}${row}`);

                    cell.value = `${item.line1}\n${item.line2}`;

                    cell.style = {
                        ...cell.style,
                        alignment: { wrapText: true, vertical: "middle", horizontal: "center" }
                    };

                    row += 2;

                } else {

                    const cell = sheet.getCell(`${col}${row}`);

                    cell.value = item.line1;

                   cell.style = {
                        ...cell.style,
                        alignment: { vertical: "middle", horizontal: "left" }
                    };

                    row++;

                }

            });
                        const total = totalMap[key];
            if (!total) return;

            let summary = `大人${total.adults}名`;
            if (total.soinet > 0) summary += ` 添い${total.soinet}`;

            const bags = [
                ["特大", total.tokudai],
                ["大", total.large],
                ["中", total.medium],
                ["小", total.small]
            ]
                .filter(([, count]) => count > 0)
                .map(([label, count]) => `${label}${count}`)
                .join(" ");
            if (bags) summary += `（${bags}）`;

            // 6-7: mỗi giờ 10 dòng, 7-10: mỗi giờ 11 dòng
            const blockSize = earlyMap[key] ? 10 : 11;
            const lastRow = baseRow + blockSize - 1;

            if (row <= lastRow) {
                const cell = sheet.getCell(`${col}${lastRow}`);
                cell.value = summary;
                cell.style = {
                    ...cell.style,
                    font: { ...cell.font, bold: true },
                    alignment: { vertical: "middle", horizontal: "right" }
                };
            } else {
                const cell = sheet.getCell(`${col}${row - 1}`);
                cell.value = `${cell.value}\n${summary}`;
                cell.style = {
                    ...cell.style,
                    alignment: { ...cell.alignment, wrapText: true }
                };
            }
        });

        earlyFullTimes.forEach(time => {
            markTimeStopLabel(workbook, sheetEarly, time);
        });

        lateFullTimes.forEach(time => {
            markTimeStopLabel(workbook, sheetLate, time);
        });

        if (isStopped) {
            sheetEarly.getCell("C3").value = "ホテル";
            sheetEarly.getCell("D3").value = "ラッキータクシー";
            markHotelStopCells(workbook, sheetEarly);
        }
        const buffer = await workbook.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `bus_${date}.xlsx`);

    } catch (error) {
        console.error(error);
        alert("Excel出力エラー");
    }
}

// =====================================
// ALL BOOKINGS POPUP
// =====================================
document.querySelectorAll(".showAllBookingsBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
        const date = adminDate.value;
        const snapshot = await db.ref("reservations/" + date).get();
        const data = snapshot.val();

        allBookingsList.innerHTML = "";

        if (!data) {
            allBookingsList.innerHTML = "<div>データなし</div>";
            allBookingsPopup.classList.remove("hidden");
            return;
        }

        const arr = Object.entries(data).map(([id, item]) => ({ id, ...item }));
        const filtered = arr.filter(item => !item.archived && item.status !== "canceled" && item.status !== "moved");

        filtered.sort((a, b) => (parseInt(a.room) || 0) - (parseInt(b.room) || 0));

        filtered.forEach(item => {
            const div = document.createElement("div");
            div.className = "booking-list-line";

            let luggage = "";
            if (item.tokudai > 0) luggage += ` 特大${item.tokudai}`;
            if (item.large > 0) luggage += ` 大${item.large}`;
            if (item.medium > 0) luggage += ` 中${item.medium}`;
            if (item.small > 0) luggage += ` 小${item.small}`;

            div.innerHTML = `
                <div class="booking-time">${item.time}</div>
                <div class="booking-room">R${item.room || "-"}</div>
                <div class="booking-name">${item.name || ""}${luggage}</div>
                <div class="booking-pax">${item.adults || 0}名</div>
            `;
            allBookingsList.appendChild(div);
        });

        allBookingsPopup.classList.remove("hidden");
    });
});

// ==========================================
// TỰ ĐỘNG LỌC CÁC ICON GROUP ĐANG ĐƯỢC DÙNG
// ==========================================
function populateExistingGroups() {
    if (!existingGroupsSelect) return;

    // Lấy icon hiện tại đang được chọn (hữu ích khi ở chế độ chỉnh sửa phòng cũ)
    const currentSelectedIcon = groupIcon ? groupIcon.value : "";

    // 1. XỬ LÝ Ô CHỌN NHÓM ĐÃ CÓ (existingGroupsSelect)
    // Xóa danh sách cũ đi để cập nhật mới
    existingGroupsSelect.innerHTML = '<option value="">選択...</option>';

    const usedIcons = new Set();

    // Quét qua toàn bộ dữ liệu xe chạy trong ngày
    Object.values(globalCurrentData).forEach(item => {
        if (item.archived || item.status === "canceled" || item.status === "moved") return;

        // Nếu có phòng nào đã chọn Icon, thì giữ icon đó lại
        if (item.groupIcon && item.groupIcon.trim() !== "") {
            usedIcons.add(item.groupIcon);
        }
    });

    // Nạp các icon tìm được vào ô lựa chọn グループ済
    usedIcons.forEach(icon => {
        const option = document.createElement("option");
        option.value = icon;
        option.textContent = icon;
        existingGroupsSelect.appendChild(option);
    });


    // 2. TỰ ĐỘNG LỌC Ô CHỌN ICON CHÍNH (groupIcon)
    if (groupIcon) {
        // Danh sách toàn bộ 10 icon mẫu cố định hệ thống của bạn
        const ALL_ICONS = ['●', '○', '■', '□', '▲', '△', '◆', '◇', '★', '☆'];

        // Xóa trắng ô chọn chính và nạp lại tùy chọn mặc định "なし"
        groupIcon.innerHTML = '<option value="">なし</option>';

        ALL_ICONS.forEach(icon => {
            // ĐIỀU KIỆN: Nếu icon ĐÃ ĐƯỢC DÙNG (có trong usedIcons)
            // VÀ icon đó KHÔNG PHẢI là icon của chính phòng đang mở lên để sửa (currentSelectedIcon)
            // thì ta bỏ qua (ẩn đi, không cho hiện ở danh sách tạo nhóm mới nữa)
            if (usedIcons.has(icon) && icon !== currentSelectedIcon) {
                return;
            }

            // Nếu chưa được dùng, hoặc là của chính phòng đang sửa thì tạo option hiển thị bình thường
            const option = document.createElement("option");
            option.value = icon;
            option.textContent = icon + ' ';
            groupIcon.appendChild(option);
        });

        // Khôi phục lại đúng vị trí icon được chọn ban đầu cho phòng
        groupIcon.value = currentSelectedIcon;
    }
}

if (existingGroupsSelect) {
    existingGroupsSelect.addEventListener("change", function () {

        if (!this.value) return;

        const icon = this.value;

        let option = [...groupIcon.options]
            .find(o => o.value === icon);

        if (!option) {

            option = document.createElement("option");
            option.value = icon;
            option.textContent = icon;

            groupIcon.appendChild(option);
        }

        groupIcon.value = icon;
    });
}

if (closeAllBookingsBtn) {
    closeAllBookingsBtn.addEventListener("click", () => {
        allBookingsPopup.classList.add("hidden");
    });
}

if (allBookingsPopup) {
    allBookingsPopup.addEventListener("click", (e) => {
        if (e.target === allBookingsPopup) {
            allBookingsPopup.classList.add("hidden");
        }
    });
}
document.addEventListener("click", async (e) => {

    const btn = e.target.closest("#hotelStopBtn");
    if (!btn) return;

    const ref = db.ref(
        `stopHotelEarly/${adminDate.value}`
    );

    const snap = await ref.get();

    if (snap.exists()) {

        const ok = await showConfirm(
            "STOPを解除しますか？"
        );

        if (!ok) return;

        await ref.remove();

    } else {

        const ok = await showConfirm(
            "06:05～07:00 ホテル車を停止しますか？"
        );

        if (!ok) return;

        await ref.set({
            stop: true,
            updatedAt: Date.now()
        });

    }

    loadReservations();
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Home") {
        event.preventDefault();

        document.getElementById("updateBtn").click();
    }
});
// Chạy khởi tạo dữ liệu lần đầu tiên khi tải trang
loadReservations();
