// SPDX-License-Identifier: AGPL-3.0-or-later
// Entry point of the empty rubric World (step 51): as rapport-po-main.typ, for render_rubric.
#import "rapport.typ": setup
#import "rapport-po.typ": render_rubric

#let data = json("data.json")

#show: setup.with(watermark: data.at("watermark", default: true))
#render_rubric(data.rubric_info)
