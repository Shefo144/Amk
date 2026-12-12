
from flask import Flask, render_template, request, jsonify
import pandas as pd
import os
import json
import ast
import re

from rdf_reader import get_ontology_data

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static")
)

DATA_FILE = os.path.join(BASE_DIR, "data", "football_players.csv")
ADDED_FILE = os.path.join(BASE_DIR, "data", "added_players.json")


# ---------------- LOAD CSV DATABASE ----------------

df = pd.read_csv(DATA_FILE)
df.columns = df.columns.str.strip()

# التأكد من وجود الأعمدة الأساسية
for column in ["ID", "Name", "Position", "Team", "Nation"]:
    if column not in df.columns:
        df[column] = ""

df["ID"] = pd.to_numeric(df["ID"], errors="coerce")


# ---------------- HELPER FUNCTIONS ----------------

def clean_value(value):
    if value is None:
        return None

    if hasattr(value, "item"):
        value = value.item()

    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass

    return value


def player_to_dict(row):
    return {
        key: clean_value(value)
        for key, value in row.items()
    }


def save_added_players(players):
    os.makedirs(os.path.dirname(ADDED_FILE), exist_ok=True)

    with open(ADDED_FILE, "w", encoding="utf-8") as file:
        json.dump(
            players,
            file,
            ensure_ascii=False,
            indent=4
        )


def get_added_players():

    if not os.path.exists(ADDED_FILE):
        return []

    try:
        with open(ADDED_FILE, "r", encoding="utf-8") as file:
            data = json.load(file)

        if not isinstance(data, list):
            return []

    except (json.JSONDecodeError, OSError):
        return []

    # أكبر ID موجود في ملف CSV
    csv_ids = pd.to_numeric(df["ID"], errors="coerce").dropna()

    max_id = int(csv_ids.max()) if not csv_ids.empty else 0

    # IDs الموجودة بالفعل في اللاعبين المضافين
    used_ids = set()

    for player in data:
        try:
            player_id = int(float(player.get("ID")))
            if player_id > max_id:
                used_ids.add(player_id)
        except (TypeError, ValueError):
            continue

    next_id = max_id + 1

    changed = False

    # إعطاء ID فريد لأي لاعب قديم ليس لديه ID
    # أو لديه ID مكرر مع لاعب آخر
    csv_id_set = set(int(x) for x in csv_ids)

    for player in data:

        try:
            player_id = int(float(player.get("ID")))
        except (TypeError, ValueError):
            player_id = None

        if player_id is None or player_id in csv_id_set:
            while next_id in used_ids or next_id in csv_id_set:
                next_id += 1

            player["ID"] = next_id
            used_ids.add(next_id)
            next_id += 1
            changed = True

        else:
            player["ID"] = player_id

    # حفظ الـ IDs الجديدة داخل JSON حتى تظل ثابتة
    if changed:
        save_added_players(data)

    return data


# ---------------- COMBINE ALL PLAYERS ----------------

def get_all_players():

    csv_players = df.copy()

    added = get_added_players()

    if not added:
        return csv_players

    added_df = pd.DataFrame(added)

    # دمج الأعمدة بدون تعديل df الأصلي
    all_columns = list(csv_players.columns)

    for column in added_df.columns:
        if column not in all_columns:
            all_columns.append(column)

    csv_players = csv_players.reindex(columns=all_columns)
    added_df = added_df.reindex(columns=all_columns)

    combined = pd.concat(
        [csv_players, added_df],
        ignore_index=True
    )

    # توحيد نوع ID
    combined["ID"] = pd.to_numeric(
        combined["ID"],
        errors="coerce"
    )

    return combined


# ---------------- POSITION HELPER ----------------

def position_tokens(value):

    if value is None:
        return set()

    if isinstance(value, float) and pd.isna(value):
        return set()

    if isinstance(value, str):
        try:
            value = ast.literal_eval(value)
        except (ValueError, SyntaxError):
            value = re.split(r"[,/;|\s]+", value)

    if not isinstance(value, (list, tuple, set)):
        value = [value]

    return {
        str(item).strip().upper()
        for item in value
        if str(item).strip()
    }


# ---------------- HOME ----------------

@app.route("/")
def home():
    return render_template("index.html")


# ---------------- PLAYER DATABASE ----------------

@app.route("/api/players")
def get_players():

    results = get_all_players()

    search = request.args.get("search", "").strip()
    position = request.args.get("position", "").strip().upper()
    team = request.args.get("team", "").strip()
    nation = request.args.get("nation", "").strip()

    try:
        page = max(1, int(request.args.get("page", 1)))
        limit = min(100, max(1, int(request.args.get("limit", 24))))
    except ValueError:
        return jsonify({"error": "Invalid page or limit"}), 400

    # البحث بالاسم أو ID
    if search:

        name_match = results["Name"].astype(str).str.contains(
            search,
            case=False,
            na=False,
            regex=False
        )

        id_match = results["ID"].astype(str).str.contains(
            search,
            case=False,
            na=False,
            regex=False
        )

        results = results[name_match | id_match]

    # فلترة المركز الأساسي والمراكز البديلة
    if position:

        main_match = results["Position"].apply(
            lambda value: position in position_tokens(value)
        )

        if "Alternative positions" in results.columns:
            alternative_match = results["Alternative positions"].apply(
                lambda value: position in position_tokens(value)
            )
        else:
            alternative_match = pd.Series(
                False,
                index=results.index
            )

        results = results[main_match | alternative_match]

    if team:
        results = results[
            results["Team"].astype(str).str.contains(
                team,
                case=False,
                na=False,
                regex=False
            )
        ]

    if nation:
        results = results[
            results["Nation"].astype(str).str.contains(
                nation,
                case=False,
                na=False,
                regex=False
            )
        ]

    total = len(results)

    start = (page - 1) * limit
    selected = results.iloc[start:start + limit]

    players = [
        player_to_dict(row)
        for _, row in selected.iterrows()
    ]

    return jsonify({
        "players": players,
        "total": total,
        "page": page,
        "pages": (total + limit - 1) // limit
    })


# ---------------- COMPARISON OPTIONS ----------------

@app.route("/api/player-options")
def player_options():

    players = get_all_players()

    columns = ["ID", "Name", "Position", "OVR"]

    for column in columns:
        if column not in players.columns:
            players[column] = ""

    players = players[columns].copy()

    players = players.sort_values(
        "Name",
        key=lambda column: column.astype(str).str.casefold()
    )

    result = []

    for _, row in players.iterrows():

        player_id = clean_value(row["ID"])

        if player_id is None:
            continue

        result.append({
            "ID": int(player_id),
            "Name": str(row["Name"]),
            "Position": str(row["Position"]),
            "OVR": clean_value(row["OVR"])
        })

    return jsonify(result)


# ---------------- SINGLE PLAYER ----------------

@app.route("/api/player/<int:player_id>")
def get_player(player_id):

    players = get_all_players()

    result = players[
        pd.to_numeric(players["ID"], errors="coerce") == player_id
    ]

    if result.empty:
        return jsonify({"error": "Player not found"}), 404

    return jsonify(player_to_dict(result.iloc[0]))


# ---------------- METADATA ----------------

@app.route("/api/meta")
def get_metadata():

    players = get_all_players()

    return jsonify({
        "total_players": int(len(players)),

        "positions": sorted(
            players["Position"].dropna().astype(str).unique().tolist()
        ),

        "teams": sorted(
            players["Team"].dropna().astype(str).unique().tolist()
        ),

        "nations": sorted(
            players["Nation"].dropna().astype(str).unique().tolist()
        )
    })


# ---------------- RDF ONTOLOGY ----------------

@app.route("/api/ontology")
def ontology():

    try:
        return jsonify(get_ontology_data())

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# ---------------- ADDED PLAYERS ----------------

@app.route("/api/added-players")
def added_players():
    return jsonify(get_added_players())


@app.route("/api/add-player", methods=["POST"])
def add_player():

    player = request.get_json(silent=True)

    if not isinstance(player, dict):
        return jsonify({
            "error": "Invalid player data"
        }), 400

    name = str(player.get("Name", "")).strip()

    if not name:
        return jsonify({
            "error": "Player name is required"
        }), 400

    added = get_added_players()

    # حساب ID جديد من جميع اللاعبين
    all_players = get_all_players()

    numeric_ids = pd.to_numeric(
        all_players["ID"],
        errors="coerce"
    ).dropna()

    new_id = (
        int(numeric_ids.max()) + 1
        if not numeric_ids.empty
        else 1
    )

    player["ID"] = new_id
    player["Name"] = name

    # القيم الافتراضية
    defaults = {
        "Position": "",
        "Team": "",
        "Nation": "",
        "card": "",
        "OVR": "",
        "PAC": "",
        "SHO": "",
        "PAS": "",
        "DRI": "",
        "DEF": "",
        "PHY": ""
    }

    for field, default_value in defaults.items():
        player.setdefault(field, default_value)

    player["source"] = "User Added"

    # حفظ اللاعب في JSON
    added.append(player)
    save_added_players(added)

    return jsonify({
        "message": "Player added successfully",
        "player": player
    }), 201


# ---------------- RUN APPLICATION ----------------

if __name__ == "__main__":
    app.run(debug=True)



