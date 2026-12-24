//! The owner's notes and reports, in the Engine's field names. Every result has a `state`, as in
//! `pages`. JS names a report, its contents and an idempotency key, never a path.
use super::{
    fault,
    pages::{keyed, told, whole},
    NativeCrew,
};
use marlotte_approvals::hosted::session::desktop::Keeps;
use marlotte_engine_api::CreateReport;
use napi::bindgen_prelude::Buffer;
use napi_derive::napi;
use serde_json::{json, Value};

fn invalid<T>(_: T) -> napi::Error {
    napi::Error::from_reason("The report is not valid.")
}

#[napi]
impl NativeCrew {
    /// `input` is `reports.create`'s, as JSON text. `{state: "saved", report}` once the Engine's
    /// receipt says so, `{state: "unknown"}`, or an outcome that saved nothing.
    #[napi]
    pub async fn create_report(&self, input: String, key: String) -> napi::Result<Value> {
        let input: CreateReport = serde_json::from_str(&input).map_err(invalid)?;
        if !keyed(&key) {
            return Err(invalid(()));
        }
        told(
            self.host.create_report(input, key).await,
            |created| json!({ "state": "saved", "report": created.report }),
        )
    }

    /// `{state: "ok", list}`, newest first. `list.resolves` when the Engine can resolve a report.
    #[napi]
    pub async fn list_reports(&self, before: Option<f64>) -> napi::Result<Value> {
        let before = before.map(|n| whole(n).ok_or_else(|| invalid(()))).transpose()?;
        told(self.host.list_reports(before).await, |list| json!({ "state": "ok", "list": list }))
    }

    /// `{state: "ok", now}` with what holds now, `{state: "unknown"}`, or an outcome that changed nothing.
    #[napi]
    pub async fn resolve_report(&self, report: f64, resolved: bool, key: String) -> napi::Result<Value> {
        let report = whole(report).ok_or_else(|| invalid(()))?;
        if !keyed(&key) {
            return Err(invalid(()));
        }
        told(
            self.host.resolve_report(report, resolved, key).await,
            |now| json!({ "state": "ok", "now": now }),
        )
    }

    /// `{state: "ok", age, room}`: days, or null when this Engine deletes no answered report, and bytes.
    #[napi]
    pub async fn report_keeping(&self) -> napi::Result<Value> {
        told(self.host.keeping().await, |now| json!({ "state": "ok", "age": now.age, "room": now.room }))
    }

    /// `what` is `age` or `room`. `{state: "ok"}`, `{state: "unknown"}`, or an outcome that changed nothing.
    #[napi]
    pub async fn keep_reports(&self, what: String, value: f64, key: String) -> napi::Result<Value> {
        let what = match what.as_str() {
            "age" => Keeps::Age,
            "room" => Keeps::Room,
            _ => return Err(invalid(())),
        };
        let value = whole(value).ok_or_else(|| invalid(()))?;
        if !keyed(&key) {
            return Err(invalid(()));
        }
        told(self.host.keep(what, value, key).await, |()| json!({ "state": "ok" }))
    }

    /// `{state: "ok", report}`, without where its attachments are kept.
    #[napi]
    pub async fn show_report(&self, report: f64) -> napi::Result<Value> {
        let report = whole(report).ok_or_else(|| invalid(()))?;
        told(self.host.show_report(report).await, |shown| {
            let mut shown = json!(shown);
            for attachment in shown["attachments"].as_array_mut().into_iter().flatten() {
                attachment.as_object_mut().map(|a| a.remove("path"));
            }
            json!({ "state": "ok", "report": shown })
        })
    }

    /// The report's picture, or null when it has none now.
    #[napi]
    pub async fn report_picture(&self, report: f64) -> napi::Result<Option<Buffer>> {
        let report = whole(report).ok_or_else(|| invalid(()))?;
        let picture = self.host.report_picture(report).await.map_err(fault)?;
        Ok(picture.map(Buffer::from))
    }

    /// `{state: "ok", cursor, answers}`. `answers` is null while there are none after `cursor`.
    #[napi]
    pub async fn report_answers(&self, cursor: Option<String>) -> napi::Result<Value> {
        told(
            self.host.report_answers(cursor).await,
            |said| json!({ "state": "ok", "cursor": said.cursor, "answers": said.answers }),
        )
    }
}
