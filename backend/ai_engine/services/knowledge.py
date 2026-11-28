"""Persistent knowledge is stored by the API; this service only extracts/embeds."""
from functools import lru_cache
import hashlib
import math
from pydantic import BaseModel, Field
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_google_genai import GoogleGenerativeAIEmbeddings
from backend.ai_engine.config.settings import get_settings


class KnowledgeSection(BaseModel):
    text: str = Field(max_length=300000)
    page: int | None = Field(default=None, ge=1, le=100000)
    section: str | None = Field(default=None, max_length=300)


class IndexRequest(BaseModel):
    title: str = Field(max_length=180)
    sections: list[KnowledgeSection] = Field(max_length=300)


class QueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)


@lru_cache
def embeddings():
    settings = get_settings()
    return GoogleGenerativeAIEmbeddings(model=settings.embedding_model, api_key=settings.api_key, output_dimensionality=768, request_options={"timeout": 40})


def normalize(vector):
    if len(vector) != 768 or not all(math.isfinite(value) for value in vector):
        raise ValueError("Invalid embedding response.")
    norm = math.sqrt(sum(value * value for value in vector))
    if not norm:
        raise ValueError("Empty embedding.")
    return [value / norm for value in vector]


def split_sections(sections):
    splitter = RecursiveCharacterTextSplitter(chunk_size=1800, chunk_overlap=240, separators=["\n\n", "\n", ". ", " ", ""])
    chunks = []
    for section in sections:
        for text in splitter.split_text(section.text):
            chunks.append({"content": text, "page": section.page, "section": section.section, "contentHash": hashlib.sha256(text.encode()).hexdigest()})
            if len(chunks) >= 200:
                return chunks
    return chunks


def index_sections(payload):
    if sum(len(section.text) for section in payload.sections) > 350000:
        raise ValueError("Document text is too large.")
    chunks = split_sections(payload.sections)
    if not chunks:
        return {"chunks": [], "model": get_settings().embedding_model}
    # LangChain uses RETRIEVAL_DOCUMENT for documents, RETRIEVAL_QUERY for queries.
    vectors = embeddings().embed_documents([payload.title + "\n" + item["content"] for item in chunks], batch_size=32)
    if len(vectors) != len(chunks):
        raise ValueError("Incomplete embedding response.")
    return {"chunks": [{**item, "embedding": normalize(vector)} for item, vector in zip(chunks, vectors)], "model": get_settings().embedding_model}


def embed_query(payload):
    return {"embedding": normalize(embeddings().embed_query(payload.query)), "model": get_settings().embedding_model}
