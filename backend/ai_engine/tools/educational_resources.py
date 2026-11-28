import re
from langchain_core.tools import tool


def terms(text: str) -> set[str]:
    return set(re.findall(r"[\w]{2,}", text.casefold()))


def create_resource_tools(resources: list[dict]):
    """Tools cannot query the database or expand the server's authorization scope."""
    by_id = {item["id"]: item for item in resources}

    @tool
    def search_educational_resources(query: str, subject: str = "") -> list[dict]:
        """Find relevant learning resources in the authorized resource snapshot."""
        query_terms = terms(query[:300])
        ranked = []
        for item in resources:
            if subject and subject.casefold() not in item["subject"].casefold():
                continue
            title_terms = terms(item["title"] + " " + item["subject"] + " " + (item.get("topic") or ""))
            body_terms = terms(item["description"] + " " + (item.get("text") or ""))
            score = len(query_terms & title_terms) * 4 + len(query_terms & body_terms)
            if score or not query_terms:
                ranked.append((score, item))
        ranked.sort(key=lambda pair: pair[0], reverse=True)
        return [{key: item.get(key) for key in ["id", "title", "subject", "type", "description", "href", "educationLevel", "topic", "fileName", "mimeType", "fileSize"]} for _, item in ranked[:8]]

    @tool
    def read_learning_resource(resource_id: str) -> dict:
        """Read the actual authorized text of a learning resource and its citation link."""
        item = by_id.get(resource_id)
        if not item:
            return {"error": "This resource is not in the authorized snapshot."}
        return {"id": item["id"], "title": item["title"], "href": item["href"], "text": (item.get("text") or "")[:25000], "citations": item.get("citations", []), "notice": None if item.get("text") else "No readable document text is available. Only the title and description are known.", "description": item["description"]}

    return [search_educational_resources, read_learning_resource]
