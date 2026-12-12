const API = "/api";

let currentPage = 1;
let totalPages = 1;
let squad = [];
let selectedSquadSlot = null;
let comparisonPlayersLoaded = false;

const $ = (id) => document.getElementById(id);

async function api(url, options = {}) {
    const response = await fetch(API + url, options);

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Something went wrong");
    }

    return response.json();
}


// ---------------- NAVIGATION ----------------

function showSection(sectionId) {
    document.querySelectorAll(".page-section").forEach(section => {
        section.classList.remove("active");
    });

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.remove("active");
    });

    $(sectionId).classList.add("active");

    const activeButton = document.querySelector(
        `.nav-item[data-section="${sectionId}"]`
    );

    if (activeButton) activeButton.classList.add("active");

    const titles = {
        dashboard: "Dashboard",
        database: "Player Database",
        comparison: "Player Comparison",
        squad: "Squad Builder",
        "add-player": "Add Player",
        ontology: "RDF Ontology"
    };

    $("page-title").textContent = titles[sectionId] || "TACTIX";

    if (sectionId === "database") loadPlayers(1);

    if (sectionId === "squad") {
        renderFormation();
        searchSquadPlayers();
    }

    if (sectionId === "comparison") loadComparisonPlayers();
    if (sectionId === "ontology") loadOntology();
}

document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
        showSection(button.dataset.section);
    });
});


// ---------------- PLAYER CARDS ----------------

function createPlayerCard(player) {
    const image = player.card || "";
    const rating = player.OVR ?? "--";
    const name = player.Name || "Unknown Player";
    const position = player.Position || "--";
    const team = player.Team || "Unknown Team";

    const card = document.createElement("div");
    card.className = "player-card";

    const imageBox = document.createElement("div");
    imageBox.className = "player-image";

    const ratingBadge = document.createElement("span");
    ratingBadge.className = "rating";
    ratingBadge.textContent = rating;
    imageBox.appendChild(ratingBadge);

    if (image) {
        const img = document.createElement("img");
        img.src = image;
        img.alt = name;
        img.loading = "lazy";
        img.onerror = () => {
            img.style.display = "none";
        };
        imageBox.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "player-info";

    const title = document.createElement("h3");
    title.textContent = name;

    const details = document.createElement("p");
    details.textContent = `${position} • ${team}`;

    const nation = document.createElement("p");
    nation.textContent = player.Nation || "Nation unavailable";

    const stats = document.createElement("div");
    stats.className = "player-stats";

    ["PAC", "SHO", "PAS", "DRI"].forEach(key => {
        const item = document.createElement("span");
        const value = document.createElement("b");

        item.textContent = key;
        value.textContent = player[key] ?? "--";
        item.appendChild(value);
        stats.appendChild(item);
    });

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const compareButton = document.createElement("button");
    compareButton.className = "secondary-btn";
    compareButton.textContent = "Compare";

    compareButton.addEventListener("click", async () => {
        showSection("comparison");
        await loadComparisonPlayers();
        $("compare-one").value = String(player.ID);
    });

    const squadButton = document.createElement("button");
    squadButton.className = "secondary-btn";
    squadButton.textContent = "Add to Squad";
    squadButton.addEventListener("click", () => addToSquad(player));

    actions.append(compareButton, squadButton);

    info.append(title, details, nation, stats, actions);
    card.append(imageBox, info);

    return card;
}


// ---------------- DASHBOARD ----------------

async function loadDashboard() {
    try {
        const meta = await api("/meta");

        $("total-players").textContent =
            Number(meta.total_players).toLocaleString();

        $("total-positions").textContent = meta.positions.length;
        $("total-teams").textContent = meta.teams.length;
        $("total-nations").textContent = meta.nations.length;

        const result = await api("/players?page=1&limit=4");

        const top = [...result.players].sort(
            (a, b) => Number(b.OVR || 0) - Number(a.OVR || 0)
        );

        const container = $("top-players");
        container.replaceChildren();

        top.forEach(player => {
            container.appendChild(createPlayerCard(player));
        });

    } catch (error) {
        $("top-players").textContent = error.message;
    }
}


// ---------------- FILTERS ----------------

async function loadFilters() {
    try {
        const meta = await api("/meta");

        fillSelect("position-filter", meta.positions, "All Positions");
        fillSelect("team-filter", meta.teams, "All Teams");
        fillSelect("nation-filter", meta.nations, "All Nations");

    } catch (error) {
        console.error(error);
    }
}

function fillSelect(id, values, label) {
    const select = $(id);
    select.replaceChildren();

    const first = document.createElement("option");
    first.value = "";
    first.textContent = label;
    select.appendChild(first);

    values.forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
    });
}


// ---------------- PLAYER DATABASE ----------------

async function loadPlayers(page = 1) {
    currentPage = page;

    const params = new URLSearchParams({
        search: $("search-input").value,
        position: $("position-filter").value,
        team: $("team-filter").value,
        nation: $("nation-filter").value,
        page: currentPage,
        limit: 24
    });

    const container = $("players-grid");
    container.textContent = "Loading players...";

    try {
        const result = await api("/players?" + params.toString());

        container.replaceChildren();

        if (!result.players.length) {
            container.textContent = "No players found.";
        }

        result.players.forEach(player => {
            container.appendChild(createPlayerCard(player));
        });

        totalPages = result.pages || 1;

        $("results-count").textContent =
            `${result.total.toLocaleString()} players found`;

        $("page-info").textContent =
            `Page ${currentPage} of ${totalPages}`;

        $("previous-page").disabled = currentPage <= 1;
        $("next-page").disabled = currentPage >= totalPages;

    } catch (error) {
        container.textContent = error.message;
    }
}

$("previous-page").addEventListener("click", () => {
    if (currentPage > 1) loadPlayers(currentPage - 1);
});

$("next-page").addEventListener("click", () => {
    if (currentPage < totalPages) loadPlayers(currentPage + 1);
});

$("search-input").addEventListener("keydown", event => {
    if (event.key === "Enter") loadPlayers(1);
});


// ---------------- PLAYER COMPARISON ----------------

async function loadComparisonPlayers() {
    if (comparisonPlayersLoaded) return;

    const firstSelect = $("compare-one");
    const secondSelect = $("compare-two");

    try {
        const players = await api("/player-options");

        [firstSelect, secondSelect].forEach((select, index) => {
            const placeholder = index === 0
                ? "Select First Player"
                : "Select Second Player";

            select.replaceChildren();

            const firstOption = document.createElement("option");
            firstOption.value = "";
            firstOption.textContent = placeholder;
            select.appendChild(firstOption);

            players.forEach(player => {
                const option = document.createElement("option");

                option.value = player.ID;
                option.textContent =
                    `${player.Name} (${player.Position || "N/A"} • ${player.OVR ?? "--"})`;

                select.appendChild(option);
            });
        });

        comparisonPlayersLoaded = true;

    } catch (error) {
        $("comparison-result").textContent = error.message;
    }
}

async function comparePlayers() {
    await loadComparisonPlayers();

    const firstId = $("compare-one").value;
    const secondId = $("compare-two").value;
    const output = $("comparison-result");

    if (!firstId || !secondId) {
        output.textContent = "Select both players first.";
        return;
    }

    if (firstId === secondId) {
        output.textContent = "Choose two different players.";
        return;
    }

    output.textContent = "Loading comparison...";

    try {
        const [first, second] = await Promise.all([
            api("/player/" + encodeURIComponent(firstId)),
            api("/player/" + encodeURIComponent(secondId))
        ]);

        output.replaceChildren();

        const cards = document.createElement("div");
        cards.className = "compare-cards";

        [first, second].forEach(player => {
            const card = document.createElement("div");
            card.className = "compare-player";

            if (player.card) {
                const img = document.createElement("img");
                img.src = player.card;
                img.alt = player.Name;
                card.appendChild(img);
            }

            const name = document.createElement("h3");
            name.textContent = player.Name;

            const info = document.createElement("p");
            info.textContent = `${player.Position} • ${player.Team}`;

            const overall = document.createElement("h2");
            overall.textContent = `OVR ${player.OVR}`;

            card.append(name, info, overall);
            cards.appendChild(card);
        });

        output.appendChild(cards);

        const attributes = ["PAC", "SHO", "PAS", "DRI", "DEF", "PHY"];

        attributes.forEach(attribute => {
            const row = document.createElement("div");
            row.className = "attribute-row";

            const label = document.createElement("span");
            label.textContent = attribute;

            const value1 = document.createElement("b");
            value1.textContent = first[attribute] ?? "--";

            const value2 = document.createElement("b");
            value2.textContent = second[attribute] ?? "--";

            row.append(label, value1, value2);
            output.appendChild(row);
        });

    } catch (error) {
        output.textContent = error.message;
    }
}


// ---------------- SQUAD BUILDER ----------------

const formations = {
    "4-3-3": [
        ["LW", 25, 12], ["ST", 50, 8], ["RW", 75, 12],
        ["CM", 32, 38], ["CM", 50, 32], ["CM", 68, 38],
        ["LB", 12, 65], ["CB", 37, 72], ["CB", 63, 72],
        ["RB", 88, 65], ["GK", 50, 92]
    ],

    "4-2-3-1": [
        ["ST", 50, 8],
        ["CAM", 50, 27], ["LM", 20, 32], ["RM", 80, 32],
        ["CDM", 38, 48], ["CDM", 62, 48],
        ["LB", 12, 70], ["CB", 37, 75], ["CB", 63, 75],
        ["RB", 88, 70], ["GK", 50, 92]
    ],

    "4-4-2": [
        ["ST", 38, 10], ["ST", 62, 10],
        ["LM", 12, 38], ["CM", 38, 42], ["CM", 62, 42], ["RM", 88, 38],
        ["LB", 12, 70], ["CB", 37, 75], ["CB", 63, 75],
        ["RB", 88, 70], ["GK", 50, 92]
    ],

    "3-5-2": [
        ["ST", 38, 10], ["ST", 62, 10],
        ["LM", 12, 38], ["CM", 32, 42], ["CAM", 50, 32],
        ["CM", 68, 42], ["RM", 88, 38],
        ["CB", 25, 72], ["CB", 50, 78], ["CB", 75, 72],
        ["GK", 50, 92]
    ]
};

function currentFormationSlots() {
    return formations[$("formation-select").value] || formations["4-3-3"];
}

function resetSquadForFormation() {
    squad = Array(currentFormationSlots().length).fill(null);
    selectedSquadSlot = null;
}

function selectSquadSlot(index, position) {
    selectedSquadSlot = index;

    $("squad-search").value = "";
    $("squad-search").placeholder = `Search for a ${position}...`;

    const heading = $("squad-picker-title");
    const hint = $("squad-picker-hint");

    if (heading) heading.textContent = `Choose a ${position} Player`;

    if (hint) {
        hint.textContent =
            "Players are filtered by this position. Select one to place him here.";
    }

    renderFormation();
    searchSquadPlayers();

    $("squad-search").focus();
}

function renderFormation() {
    const slots = currentFormationSlots();
    const container = $("formation-slots");

    // Keep the squad array the same size as the selected formation.
    if (squad.length !== slots.length) {
        squad = Array(slots.length).fill(null);
        selectedSquadSlot = null;
    }

    container.replaceChildren();

    slots.forEach((slot, index) => {
        const [position, x, y] = slot;
        const player = squad[index];

        const item = document.createElement("div");
        item.className = "pitch-slot";

        item.style.position = "absolute";
        item.style.left = x + "%";
        item.style.top = y + "%";
        item.style.transform = "translate(-50%, -50%)";

        if (selectedSquadSlot === index) {
            item.classList.add("selected-slot");
        }

        if (player) {
            if (player.card) {
                const img = document.createElement("img");
                img.src = player.card;
                img.alt = player.Name;
                item.appendChild(img);
            }

            const name = document.createElement("div");
            name.textContent = player.Name;

            const rating = document.createElement("div");
            rating.textContent = `${player.OVR ?? "--"} • ${position}`;

            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Remove";

            remove.addEventListener("click", event => {
                event.stopPropagation();

                squad[index] = null;
                renderFormation();
                selectSquadSlot(index, position);
            });

            item.append(name, rating, remove);

        } else {
            const add = document.createElement("button");
            add.type = "button";
            add.textContent = "+ " + position;

            add.addEventListener("click", () => {
                selectSquadSlot(index, position);
            });

            item.appendChild(add);
        }

        container.appendChild(item);
    });
}

function addToSquad(player) {
    let targetIndex = selectedSquadSlot;

    // If no specific position was selected, use the first empty position.
    if (targetIndex === null || targetIndex === undefined) {
        targetIndex = squad.findIndex(
            item => item === null || item === undefined
        );
    }

    if (
        targetIndex === -1 ||
        targetIndex === null ||
        targetIndex === undefined
    ) {
        alert("Your squad is full. Remove a player first.");
        return;
    }

    // Do not add the same player twice.
    const existingIndex = squad.findIndex(
        item => item && String(item.ID) === String(player.ID)
    );

    if (existingIndex !== -1 && existingIndex !== targetIndex) {
        alert("This player is already in your squad.");
        return;
    }

    squad[targetIndex] = player;
    selectedSquadSlot = null;

    const heading = $("squad-picker-title");
    const hint = $("squad-picker-hint");

    if (heading) heading.textContent = "Choose a position on the pitch";

    if (hint) {
        hint.textContent = "Click any position to see suitable players.";
    }

    $("squad-search").placeholder = "Search player name...";

    renderFormation();
    searchSquadPlayers();
}

function clearSquad() {
    // Fill every position with null instead of making an empty array.
    squad = Array(currentFormationSlots().length).fill(null);

    selectedSquadSlot = null;

    $("squad-search").value = "";
    $("squad-search").placeholder = "Search player name...";

    const heading = $("squad-picker-title");
    const hint = $("squad-picker-hint");

    if (heading) heading.textContent = "Choose a position on the pitch";

    if (hint) {
        hint.textContent = "Click any position to see suitable players.";
    }

    renderFormation();
    searchSquadPlayers();
}

$("formation-select").addEventListener("change", () => {
    resetSquadForFormation();

    $("squad-search").value = "";
    $("squad-search").placeholder = "Search player name...";

    const heading = $("squad-picker-title");
    const hint = $("squad-picker-hint");

    if (heading) heading.textContent = "Choose a position on the pitch";

    if (hint) {
        hint.textContent = "Click any position to see suitable players.";
    }

    renderFormation();
    searchSquadPlayers();
});

async function searchSquadPlayers() {
    const search = $("squad-search").value.trim();
    const container = $("squad-player-results");

    container.textContent = "Loading...";

    try {
        const params = new URLSearchParams({
            search,
            page: 1,
            limit: 8
        });

        // Filter by the pitch position the user clicked.
        if (selectedSquadSlot !== null && selectedSquadSlot !== undefined) {
            const position = currentFormationSlots()[selectedSquadSlot][0];
            params.set("position", position);
        }

        const result = await api("/players?" + params.toString());

        container.replaceChildren();

        result.players.forEach(player => {
            container.appendChild(createPlayerCard(player));
        });

        if (!result.players.length) {
            container.textContent = selectedSquadSlot !== null
                ? "No players found for this position."
                : "No players found.";
        }

    } catch (error) {
        container.textContent = error.message;
    }
}

$("squad-search").addEventListener("keydown", event => {
    if (event.key === "Enter") searchSquadPlayers();
});


// ---------------- ADD PLAYER ----------------

$("add-player-form").addEventListener("submit", async event => {
    event.preventDefault();

    const formData = new FormData(event.target);
    const player = Object.fromEntries(formData.entries());

    ["OVR", "PAC", "SHO", "PAS", "DRI", "DEF", "PHY"].forEach(key => {
        player[key] = Number(player[key] || 0);
    });

    try {
        await api("/add-player", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(player)
        });

        $("add-message").textContent = "Player added successfully!";
        $("add-message").style.color = "#b7f34a";

        event.target.reset();

    } catch (error) {
        $("add-message").textContent = error.message;
        $("add-message").style.color = "#ff7777";
    }
});


// ---------------- RDF ONTOLOGY ----------------

async function loadOntology() {
    try {
        const data = await api("/ontology");

        $("ontology-classes-count").textContent = data.classes.length;
        $("ontology-properties-count").textContent = data.properties.length;
        $("ontology-players-count").textContent = data.player_count;

        renderTags("ontology-classes", data.classes);
        renderTags("ontology-properties", data.properties);

        renderTags(
            "ontology-players",
            data.players.map(player => player.name)
        );

    } catch (error) {
        $("ontology-classes").textContent =
            "Could not load RDF: " + error.message;
    }
}

function renderTags(id, items) {
    const container = $(id);
    container.replaceChildren();

    items.forEach(item => {
        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = item;
        container.appendChild(tag);
    });
}


// ---------------- START APPLICATION ----------------

async function initializeApp() {
    resetSquadForFormation();

    await loadDashboard();
    await loadFilters();
    await loadComparisonPlayers();
    await loadPlayers(1);

    renderFormation();
    searchSquadPlayers();
}

initializeApp();



