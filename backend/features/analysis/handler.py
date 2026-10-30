from sqlmodel import Session
from backend.core.config import Settings
from backend.features.analysis.schemas import AnalysisRequest
import base64
import os
from pydantic import ValidationError
from backend.core.errors import ServiceError
from backend.features.analysis import service, provider


def analyze(
    session: Session, settings: Settings, project_id: str, payload: AnalysisRequest
):
    if not os.getenv("OPENAI_API_KEY"):
        raise ServiceError(
            503,
            "AI is not connected. Add OPENAI_API_KEY to the server .env file, then restart the backend. You can use the sample project or enter requirements manually.",
        )
    docs = service.selected_documents(session, project_id, payload.document_ids)
    usable = [d for d in docs if d["kind"] in {"PDF", "TXT"}]
    if not payload.brief.strip() and not usable:
        raise ServiceError(
            422,
            "Add a client brief or a supported PDF/TXT document first. CAD extraction is not connected.",
        )
    if sum(d["bytes"] for d in usable) > 12 * 1024 * 1024:
        raise ServiceError(
            413, "Select no more than 12 MB of PDF/TXT files per AI analysis."
        )
    content = [dict(type="input_text", text="Client brief:\n" + payload.brief)]
    for d in usable:
        if d["kind"] == "PDF":
            content.append(
                dict(
                    type="input_file",
                    filename=d["name"],
                    file_data="data:application/pdf;base64,"
                    + base64.b64encode(
                        (settings.data_dir / d["id"]).read_bytes()
                    ).decode(),
                )
            )
        else:
            content.append(
                dict(type="input_text", text=f"Document: {d['name']}\n{d['extracted']}")
            )
    request_id = service.reserve_attempt(session)
    try:
        extracted, usage = provider.extract(content, usable)
        service.record_result(
            session,
            request_id,
            "complete",
            usage.input_tokens if usage else 0,
            usage.output_tokens if usage else 0,
        )
        return dict(
            **extracted.model_dump(),
            ignored_documents=[d["name"] for d in docs if d not in usable],
        )
    except Exception as exc:
        service.record_result(session, request_id, "failed")
        if isinstance(exc, (ValueError, ValidationError)):
            raise ServiceError(
                502,
                "AI did not return a usable extraction. Review the documents or try a smaller selection.",
            ) from exc
        raise ServiceError(
            502,
            "The AI provider could not complete the analysis. Check the server API configuration, model access and provider balance.",
        ) from exc
