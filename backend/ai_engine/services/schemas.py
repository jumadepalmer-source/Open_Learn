from typing import Literal
from pydantic import BaseModel, Field, model_validator


class Actor(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    role: Literal["student", "admin", "super_admin"]
    firstName: str | None = Field(default=None, max_length=80)
    educationLevel: str | None = Field(default=None, max_length=100)
    curriculum: str | None = Field(default=None, max_length=100)
    permissions: list[str] = Field(default_factory=list, max_length=10)


class Citation(BaseModel):
    id: str = Field(max_length=100)
    title: str = Field(max_length=500)
    href: str = Field(max_length=500)
    page: int | None = None
    section: str | None = Field(default=None, max_length=300)


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=12000)


class ResourceContext(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(max_length=180)
    description: str = Field(max_length=5000)
    subject: str = Field(max_length=100)
    topic: str | None = Field(default=None, max_length=150)
    type: str = Field(max_length=30)
    status: str = Field(default="published", max_length=20)
    educationLevel: str = Field(max_length=100)
    curriculum: str | None = Field(default=None, max_length=100)
    grade: str | None = Field(default=None, max_length=100)
    course: str | None = Field(default=None, max_length=150)
    href: str = Field(max_length=300)
    text: str = Field(default="", max_length=25000)
    citations: list[Citation] = Field(default_factory=list, max_length=20)
    retrieval: str = Field(default="text", max_length=40)
    indexStatus: str = Field(default="pending", max_length=30)
    updatedAt: str | None = Field(default=None, max_length=40)
    fileName: str | None = Field(default=None, max_length=180)
    mimeType: str | None = Field(default=None, max_length=150)
    fileSize: int | None = Field(default=None, ge=0, le=104857600)


class AssistantRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    actor: Actor
    current_path: str = Field(default="/dashboard", max_length=300)
    history: list[HistoryMessage] = Field(default_factory=list, max_length=16)
    resources: list[ResourceContext] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def bound_context(self):
        if sum(len(item.text) for item in self.resources) > 180000:
            raise ValueError("Resource context is too large.")
        return self
