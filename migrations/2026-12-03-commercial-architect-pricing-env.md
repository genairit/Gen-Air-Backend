# Commercial architect pricing configuration

Set `COMMERCIAL_PROJECT_TYPE_ID` to the UUID of the commercial project type in the same database as the backend service. The UUID is environment-specific. A backend without this variable uses the previous architect workflow for non-building projects.

The commercial run checks the drawing index, calibration and takeoff evidence, verifies supplier prices and margins, prepares the quotation draft, and offers a restricted internal Excel download. Validate a representative estimator-approved package and accept the measurement tolerance and rendered sample before enabling automatic publication. This change keeps quotation publication on the existing lifecycle.
