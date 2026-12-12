
from rdflib import Graph, RDF

RDF_FILE = "data/original.rdf"


def local_name(uri):
    value = str(uri)
    return value.split("#")[-1].split("/")[-1]


def load_ontology():
    graph = Graph()
    graph.parse(RDF_FILE, format="xml")
    return graph


def get_ontology_data():
    graph = load_ontology()

    classes = set()
    properties = set()
    players = []

    for subject in graph.subjects(RDF.type, None):
        name = local_name(subject)

        if name and name not in ("type",):
            classes.add(name)

    for subject, predicate, obj in graph:
        property_name = local_name(predicate)

        if property_name and property_name not in ("type",):
            properties.add(property_name)

    for subject in graph.subjects(RDF.type, None):
        types = [local_name(x) for x in graph.objects(subject, RDF.type)]

        if "Player" in types:
            players.append({
                "id": local_name(subject),
                "name": local_name(subject).replace("Player_", "")
            })

    return {
        "classes": sorted(classes),
        "properties": sorted(properties),
        "players": players,
        "player_count": len(players)
    }
