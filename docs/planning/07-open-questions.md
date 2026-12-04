# 07 · Open questions for the client

| # | Question | Affects | Default if unanswered |
|---|---|---|---|
| 1 | Which university SSO (Google Workspace, Microsoft Entra, SAML IdP)? | F-AUTH-01 | Google + Microsoft OAuth |
| 2 | Which LMS (Moodle, Canvas, Blackboard, in-house)? Export format? | F-RPT-04 | Generic CSV |
| 3 | Exact NAAC/NBA report templates and CO attainment formula (direct/indirect weights, target levels)? | F-RPT-01/02 | NBA 3-level attainment, 80/20 direct/indirect |
| 4 | Default similarity thresholds for green/amber/red? | F-INT-07, F-PROG-05 | BR-13: green <15%, amber 15–30%, red >30% |
| 5 | Appeal window length and max retakes? | F-APL-01, F-VIVA-08 | BR-32: 7 days; BR-22: 1 retake |
| 6 | Viva language(s): English only, or Hindi/regional too? | F-VIVA-01 | English, Indian-English voice |
| 7 | File types and max size for submissions? | F-SUB-02 | PDF, DOCX, PPTX, XLSX, IPYNB, ZIP, code; 100 MB per file, 500 MB per submission; ClamAV-scanned |
| 8 | Can students see similarity score / integrity lights after publish? | F-PROG-05 | No (configurable) |
| 9 | Should the viva be time-boxed to a window after submission? | F-VIVA-03 | BR-06: 72 h after unlock |
| 10 | Who owns store accounts (Apple/Google) for the mobile app? | Release | Client account |
| 11 | Data residency requirement (India region)? | Infra | Supabase Mumbai region |
| 12 | Late-submission penalty rules? | F-PROG-05, F-ASMT-02 | Per-assessment % per day |
| 13 | Is a proctoring signal (camera) wanted in the viva? | F-VIVA-05 | No, voice only |
| 14 | Faculty sign-off: must every grade be individually approved, or is bulk approve of green acceptable policy? | F-GRADE-03 | Bulk approve allowed |
| 15 | Who is the Institution Admin for pilot? | RBAC | Client nominee |
