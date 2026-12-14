-- Feedback Learning: nguyên nhân dự đoán và cách sửa đề xuất cho từng mục trong hàng đợi.
-- cause: no_knowledge | weak_match | bad_answer | no_retrieval | system_error | unknown
-- suggested_action: add_faq | improve_article | review_prompt | review_workflow | check_workflow | review
ALTER TABLE training_items
  ADD COLUMN cause VARCHAR(30),
  ADD COLUMN suggested_action VARCHAR(30),
  ADD COLUMN evidence JSONB NOT NULL DEFAULT '{}';
CREATE INDEX training_items_cause_idx ON training_items (status, cause);
